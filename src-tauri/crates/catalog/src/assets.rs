//! Library-relative, immutable document keys. Never use a display name as a storage path.
use super::{Library, Result, photos::Imports};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeSet,
    fs,
    io::{Read, Write},
    path::Path,
};

pub(super) const MAX: u64 = 16 * 1024 * 1024;
const INVALID: &str = "Invalid document";
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Crop {
    left: u8,
    top: u8,
    right: u8,
    bottom: u8,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Document {
    pub name: String,
    pub size: u64,
    pub key: String,
}

impl Crop {
    pub fn new(left: u8, top: u8, right: u8, bottom: u8) -> Result<Self> {
        let bounds = Self {
            left,
            top,
            right,
            bottom,
        };
        if !bounds.valid() {
            return Err("Invalid crop".into());
        }
        Ok(bounds)
    }

    fn valid(&self) -> bool {
        self.right <= 100
            && self.bottom <= 100
            && self.right.saturating_sub(self.left) >= 5
            && self.bottom.saturating_sub(self.top) >= 5
    }
    pub(super) fn apply(&self, img: &image::DynamicImage) -> Result<image::DynamicImage> {
        if !self.valid() {
            return Err("Invalid crop".into());
        }
        let x = img.width() * u32::from(self.left) / 100;
        let y = img.height() * u32::from(self.top) / 100;
        let end_x = (img.width() * u32::from(self.right)).div_ceil(100);
        let end_y = (img.height() * u32::from(self.bottom)).div_ceil(100);
        Ok(img.crop_imm(x, y, end_x - x, end_y - y))
    }
}
pub(super) fn check_crops(photos: &[String], crops: &[Option<Crop>]) -> Result<()> {
    if (!crops.is_empty() && crops.len() != photos.len())
        || crops.iter().flatten().any(|c| !c.valid())
    {
        return Err("Invalid crop".into());
    }
    Ok(())
}

pub(super) fn directory(key: &str) -> Option<&'static str> {
    let (hash, ext) = key.split_once('.')?;
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    match ext {
        "pdf" => Some("datasheets"),
        "txt" | "kicad_sch" | "kicad_pcb" => Some("attachments"),
        _ => None,
    }
}

fn validate_list(docs: &[Document]) -> Result<()> {
    let mut names = BTreeSet::new();
    let mut total = 0;
    for d in docs {
        if d.size == 0
            || d.size > MAX
            || d.name.trim() != d.name
            || d.name.starts_with('.')
            || d.name.len() > 240
            || d.name.contains(['/', '\\', ':'])
            || d.name.chars().any(|c| {
                c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
            })
            || !names.insert(d.name.to_lowercase())
        {
            return Err(INVALID.into());
        }
        total += d.size;
        if total > MAX || names.len() > 16 {
            return Err(INVALID.into());
        }
    }
    Ok(())
}
impl Document {
    pub fn export_extension(&self) -> Result<String> {
        validate_list(std::slice::from_ref(self))?;
        self.checked_extension()
    }
    fn checked_extension(&self) -> Result<String> {
        directory(&self.key).ok_or(INVALID)?;
        let ext = self.extension()?;
        if self.key.rsplit_once('.').map(|(_, e)| e) != Some(ext.as_str()) {
            return Err(INVALID.into());
        }
        Ok(ext)
    }
    fn extension(&self) -> Result<String> {
        let (_, ext) = self.name.rsplit_once('.').ok_or(INVALID)?;
        Ok(ext.to_ascii_lowercase())
    }
    fn key_for(&self, bytes: &[u8]) -> Result<String> {
        let ext = self.extension()?;
        let valid = match ext.as_str() {
            "pdf" => bytes.starts_with(b"%PDF-"),
            "txt" | "kicad_sch" | "kicad_pcb" => {
                !bytes.contains(&0)
                    && std::str::from_utf8(bytes).is_ok_and(|s| match ext.as_str() {
                        "txt" => !s.starts_with("%PDF-"),
                        _ => s.trim_start().starts_with(&format!("({ext}")),
                    })
            }
            _ => false,
        };
        if !valid || bytes.len() as u64 != self.size {
            return Err(INVALID.into());
        }
        let hash: String = Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        Ok(format!("{hash}.{ext}"))
    }
    fn read(&self, root: &Path) -> Result<Vec<u8>> {
        let folder = root.join(directory(&self.key).ok_or(INVALID)?);
        let path = folder.join(&self.key);
        if !folder.symlink_metadata()?.is_dir()
            || !path.symlink_metadata()?.is_file()
            || self.size > MAX
        {
            return Err(INVALID.into());
        }
        let mut bytes = Vec::new();
        fs::File::open(path)?
            .take(self.size + 1)
            .read_to_end(&mut bytes)?;
        if self.key_for(&bytes)? != self.key {
            return Err(INVALID.into());
        }
        Ok(bytes)
    }
}

pub(super) fn prepare(root: &Path, docs: &mut [Document], imports: &mut Imports) -> Result<()> {
    validate_list(docs)?;
    for doc in docs {
        if let Some(data) = doc.key.strip_prefix("data:;base64,") {
            if data.len() as u64 != doc.size.div_ceil(3) * 4 {
                return Err(INVALID.into());
            }
            let bytes = STANDARD.decode(data).map_err(|_| INVALID)?;
            doc.key = doc.key_for(&bytes)?;
            let dir = root.join(directory(&doc.key).ok_or(INVALID)?);
            if !dir.symlink_metadata()?.is_dir() {
                return Err(INVALID.into());
            }
            if !dir.join(&doc.key).try_exists()? {
                imports.store_bytes(&dir, &doc.key, &bytes)?;
                continue;
            }
        }
        doc.read(root)?;
    }
    Ok(())
}

#[derive(Default)]
pub(super) struct Verified(BTreeSet<(String, u64)>);
impl Verified {
    pub(super) fn check(&mut self, root: Option<&Path>, docs: &[Document]) -> Result<()> {
        validate_list(docs)?;
        for doc in docs {
            doc.checked_extension()?;
            if let Some(root) = root
                && self.0.insert((doc.key.clone(), doc.size))
            {
                doc.read(root)?;
            }
        }
        Ok(())
    }
}

impl Library {
    pub fn export_document(&self, doc: &Document, dest: &Path) -> Result<()> {
        validate_list(std::slice::from_ref(doc))?;
        let parent = dest.parent().ok_or(INVALID)?;
        if parent
            .canonicalize()?
            .starts_with(self.root.canonicalize()?)
            || !dest.extension().is_some_and(|ext| {
                ext.eq_ignore_ascii_case(Path::new(&doc.name).extension().unwrap_or_default())
            })
        {
            return Err("Choose a new document outside the library".into());
        }
        let bytes = doc.read(&self.root)?;
        let mut temp = tempfile::NamedTempFile::new_in(parent)?;
        temp.write_all(&bytes)?;
        temp.as_file().sync_all()?;
        temp.persist_noclobber(dest)?;
        Ok(())
    }
}
