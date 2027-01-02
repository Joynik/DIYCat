//! CLI gallery operations. Positions are one-based. Crops travel with their image.
use crate::{Crop, Entry, Kind, Library, Part, Result, assets, ledger, photos, proposals};
use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::os::unix::fs::MetadataExt;
use std::{
    fs,
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
};

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Owner {
    Component(i64),
    Project(i64),
}

#[derive(Serialize)]
pub enum Edit {
    Add(PathBuf),
    Move(usize, usize),
    Crop(usize, Crop),
    Reset(usize),
    Remove(usize),
}

pub(super) enum Subject {
    Component(Part),
    Project(Entry),
}

fn index(position: usize, len: usize) -> Result<usize> {
    if !(1..=len).contains(&position) {
        return Err("Unknown photo position. List the gallery again.".into());
    }
    Ok(position - 1)
}

impl Subject {
    pub(super) fn read(db: &Connection, owner: Owner) -> Result<Self> {
        let subject = match owner {
            Owner::Component(id) => {
                let doc: String = db
                    .query_row("SELECT document FROM components WHERE id=?", [id], |row| {
                        row.get(0)
                    })
                    .optional()?
                    .ok_or("Unknown component")?;
                let part: Part = serde_json::from_str(&doc)?;
                if id < 1 || part.id != id {
                    return Err("Invalid component ID".into());
                }
                Self::Component(part)
            }
            Owner::Project(id) => {
                let entry = proposals::entry_by_id(db, id)?;
                if entry.kind != Kind::Project {
                    return Err("Unknown project".into());
                }
                Self::Project(entry)
            }
        };
        let (_, _, _, names, crops) = subject.fields();
        assets::check_crops(names, crops)?;
        Ok(subject)
    }

    pub(super) fn fields(&self) -> (&'static str, i64, i64, &[String], &[Option<Crop>]) {
        match self {
            Self::Component(p) => ("component", p.id, p.revision, &p.photos, &p.crops),
            Self::Project(p) => ("project", p.id, p.revision, &p.photos, &p.crops),
        }
    }
    pub(super) fn require_revision(&self, expected: i64) -> Result<()> {
        if expected < 1 || self.fields().2 != expected {
            return Err("Revision conflict. Read the current revision.".into());
        }
        Ok(())
    }
    fn view(&self) -> Value {
        let (kind, id, revision, names, crops) = self.fields();
        let photos: Vec<_> = names
            .iter()
            .enumerate()
            .map(|(i, name)| {
                json!({
                    "position":i+1,"key":name,"cover":i==0,"crop":crops.get(i)
                })
            })
            .collect();
        json!({"kind":kind,"id":id,"revision":revision,"photos":photos})
    }
    fn change(&mut self, edit: &Edit, new_image: Option<String>) -> Result<()> {
        let (names, crops) = match self {
            Self::Component(p) => (&mut p.photos, &mut p.crops),
            Self::Project(p) => (&mut p.photos, &mut p.crops),
        };
        let len = names.len();
        crops.resize(len, None);
        match edit {
            Edit::Add(_) => {
                let key = new_image.ok_or("Missing image")?;
                if names.contains(&key) {
                    return Err("Photo already in this gallery".into());
                }
                names.push(key);
                crops.push(None);
            }
            Edit::Move(from, to) => {
                let from = index(*from, len)?;
                let to = index(*to, len)?;
                let name = names.remove(from);
                let crop = crops.remove(from);
                names.insert(to, name);
                crops.insert(to, crop);
            }
            Edit::Crop(pos, bounds) => crops[index(*pos, len)?] = Some(bounds.clone()),
            Edit::Reset(pos) => crops[index(*pos, len)?] = None,
            Edit::Remove(pos) => {
                let i = index(*pos, len)?;
                names.remove(i);
                crops.remove(i);
            }
        }
        assets::check_crops(names, crops)
    }
    pub(super) fn save(
        self,
        tx: &Connection,
        root: &Path,
        imports: &mut photos::Imports,
    ) -> Result<Self> {
        Ok(match self {
            Self::Component(mut part) => {
                part.stock = ledger::balances(tx)?
                    .get(&part.id)
                    .copied()
                    .unwrap_or_default();
                let mut part = Library::validate(part)?;
                Library::check_card(tx, &mut part)?;
                Self::Component(Library::write_part(tx, root, part, imports)?)
            }
            Self::Project(entry) => Self::Project(Library::write_entry(tx, root, entry, imports)?),
        })
    }
}

fn load_source(path: &Path) -> Result<Vec<u8>> {
    const MAX: u64 = 36 * 1024 * 1024;
    let meta = path.symlink_metadata()?;
    if !meta.is_file() || meta.len() > MAX {
        return Err("Choose a regular photo file up to 36 MiB".into());
    }
    let file = fs::File::open(path)?;
    let opened = file.metadata()?;
    if !opened.is_file() || meta.dev() != opened.dev() || meta.ino() != opened.ino() {
        return Err("Photo source changed. Review again.".into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    file.take(MAX + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX
        || !matches!(
            image::guess_format(&bytes),
            Ok(image::ImageFormat::Png | image::ImageFormat::Jpeg | image::ImageFormat::WebP)
        )
    {
        return Err("Choose a PNG, JPEG or WebP up to 36 MiB".into());
    }
    Ok(bytes)
}

impl Library {
    pub fn gallery(&self, owner: Owner) -> Result<Value> {
        Ok(Subject::read(&self.db, owner)?.view())
    }

    pub fn edit_gallery(
        &mut self,
        owner: Owner,
        revision: i64,
        edit: Edit,
        confirm: Option<&str>,
    ) -> Result<Value> {
        let source = match &edit {
            Edit::Add(path) => Some(load_source(path)?),
            _ => None,
        };
        let digest = source.as_ref().map(|bytes| Sha256::digest(bytes).to_vec());
        self.reviewed(
            ("gallery", owner, revision, &edit, digest),
            confirm,
            |tx, root, imports| {
                let mut subject = Subject::read(tx, owner)?;
                subject.require_revision(revision)?;
                let before = subject.view();
                let key = if let Some(bytes) = source {
                    let encoded = photos::encode(&bytes)?;
                    Some(photos::store_webp(&root.join("images"), &encoded, imports)?)
                } else {
                    None
                };
                subject.change(&edit, key)?;
                if subject.view() == before {
                    return Err("No gallery changes".into());
                }
                let after = subject.save(tx, root, imports)?.view();
                Ok(json!({"before":before,"after":after}))
            },
        )
    }

    pub fn export_photo(
        &self,
        owner: Owner,
        revision: i64,
        position: usize,
        dest: &Path,
        uncropped: bool,
    ) -> Result<Value> {
        let parent = dest.parent().ok_or("Missing output directory")?;
        let parent = if parent.as_os_str().is_empty() {
            Path::new(".")
        } else {
            parent
        }
        .canonicalize()?;
        if parent.starts_with(self.root.canonicalize()?)
            || !dest
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("webp"))
        {
            return Err("Choose a new .webp file outside the library".into());
        }
        let subject = Subject::read(&self.db, owner)?;
        subject.require_revision(revision)?;
        let (_, _, _, names, crops) = subject.fields();
        let i = index(position, names.len())?;
        let mut bytes = photos::verified_bytes(&self.root.join("images"), &names[i])?;
        let crop = crops.get(i).and_then(Option::as_ref).filter(|_| !uncropped);
        if let Some(bounds) = crop {
            let view = bounds.apply(&photos::decode(&bytes)?)?;
            let mut out = Cursor::new(Vec::new());
            view.write_to(&mut out, image::ImageFormat::WebP)?;
            bytes = out.into_inner();
        }
        let mut output = tempfile::NamedTempFile::new_in(&parent)?;
        output.write_all(&bytes)?;
        output.as_file().sync_all()?;
        output.persist_noclobber(parent.join(dest.file_name().ok_or("Missing output name")?))?;
        Ok(
            json!({"position":position,"revision":revision,"key":names[i],"cropped":crop.is_some(),"bytes":bytes.len()}),
        )
    }
}
