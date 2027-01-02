use super::Result;
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};
use rusqlite::{Connection, TransactionBehavior};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Cursor, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

pub(super) fn filename(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    format!("{hex}.webp")
}

fn optimize(uri: &str) -> Result<Vec<u8>> {
    let (prefix, data) = uri.split_once(',').ok_or("Missing photo data")?;
    if !matches!(
        prefix,
        "data:image/webp;base64" | "data:image/jpeg;base64" | "data:image/png;base64"
    ) || data.len() > 48 * 1024 * 1024
    {
        return Err("Choose a PNG, JPEG or WebP up to 36 MiB".into());
    }
    let bytes = STANDARD.decode(data)?;
    encode(&bytes)
}
pub(super) fn encode(bytes: &[u8]) -> Result<Vec<u8>> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(16000);
    limits.max_image_height = Some(16000);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder()?;
    if decoder.total_bytes() > 256 * 1024 * 1024 {
        return Err("Image too large".into());
    }
    let orientation = decoder.orientation()?;
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    if img.width().max(img.height()) > 2000 {
        img = img.thumbnail(2000, 2000);
    }
    let mut out = Cursor::new(Vec::new());
    img.write_to(&mut out, ImageFormat::WebP)?;
    Ok(out.into_inner())
}

pub(super) fn load(dir: &Path, name: &str, thumbnail: bool) -> Result<String> {
    render(dir, name, thumbnail, None)
}
pub(super) fn render(
    dir: &Path,
    name: &str,
    thumbnail: bool,
    crop: Option<&super::Crop>,
) -> Result<String> {
    let mut bytes = verified_bytes(dir, name)?;
    if thumbnail {
        let mut img = decode(&bytes)?;
        if let Some(bounds) = crop {
            img = bounds.apply(&img)?;
        }
        let resize = img.width().max(img.height()) > 320;
        if resize {
            img = img.thumbnail(320, 320);
        }
        if crop.is_some() || resize {
            let mut out = Cursor::new(Vec::new());
            img.write_to(&mut out, ImageFormat::WebP)?;
            bytes = out.into_inner();
        }
    }
    Ok(format!("data:image/webp;base64,{}", STANDARD.encode(bytes)))
}
pub(super) fn decode(bytes: &[u8]) -> Result<DynamicImage> {
    let mut reader = ImageReader::with_format(Cursor::new(bytes), ImageFormat::WebP);
    let mut limits = Limits::default();
    limits.max_image_width = Some(2000);
    limits.max_image_height = Some(2000);
    limits.max_alloc = Some(64 * 1024 * 1024);
    reader.limits(limits);
    Ok(reader.decode()?)
}
pub(super) fn verify(dir: &Path, name: &str) -> Result<()> {
    decode(&verified_bytes(dir, name)?)?;
    Ok(())
}
pub(super) fn check_name(name: &str) -> Result<()> {
    let hash = name.strip_suffix(".webp").ok_or("Invalid attachment")?;
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid image path".into());
    }
    Ok(())
}
pub(super) fn verified_bytes(dir: &Path, name: &str) -> Result<Vec<u8>> {
    check_name(name)?;
    let file = dir.join(name);
    let meta = file.symlink_metadata()?;
    if !meta.is_file() || meta.len() > 36 * 1024 * 1024 {
        return Err("Invalid image file".into());
    }
    let bytes = fs::read(file)?;
    if filename(&bytes) != name {
        return Err("Image checksum mismatch".into());
    }
    Ok(bytes)
}

const PREFIX: &str = ".diycat-import-";

fn same_file(a: &Path, b: &Path) -> Result<bool> {
    let x = a.symlink_metadata()?;
    let y = b.symlink_metadata()?;
    Ok(x.is_file() && y.is_file() && x.dev() == y.dev() && x.ino() == y.ino())
}

// A staging link outlives process termination. Only undo our own uncommitted links.
pub(super) fn recover(root: &Path, db: &mut Connection) -> Result<()> {
    let mut pending = Vec::new();
    for item in fs::read_dir(root)? {
        let item = item?;
        let Some(file) = item.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        if let Some(name) = file.strip_prefix(PREFIX)
            && (name.strip_suffix(".webp").is_some_and(|hash| {
                hash.len() == 64 && hash.bytes().all(|c| c.is_ascii_hexdigit())
            }) || super::assets::directory(name).is_some())
            && item.file_type()?.is_file()
        {
            pending.push((item.path(), name.to_owned()));
        }
    }
    if pending.is_empty() {
        return Ok(());
    }
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    for (stage, name) in pending {
        if !stage.try_exists()? {
            continue;
        }
        let folder = super::assets::directory(&name);
        let dest = root.join(folder.unwrap_or("images")).join(&name);
        if dest.try_exists()? && same_file(&stage, &dest)? {
            let used: bool = if folder.is_some() {
                tx.query_row("SELECT EXISTS(
                    SELECT 1 FROM components, json_each(components.document,'$.documents') AS doc WHERE json_extract(doc.value,'$.key')=?1
                    UNION ALL SELECT 1 FROM entries, json_each(entries.document,'$.documents') AS doc WHERE json_extract(doc.value,'$.key')=?1
                    UNION ALL SELECT 1 FROM changes, json_each(changes.document,'$.documents') AS doc WHERE json_extract(doc.value,'$.key')=?1
                )",[&name],|row|row.get(0))?
            } else {
                tx.query_row("SELECT EXISTS(
                SELECT 1 FROM components, json_each(components.document,'$.photos') AS photo WHERE photo.value=?1
                UNION ALL
                SELECT 1 FROM entries, json_each(entries.document,'$.photos') AS photo WHERE entries.kind='project' AND photo.value=?1
                UNION ALL
                SELECT 1 FROM changes, json_each(changes.document,'$.photos') AS photo WHERE photo.value=?1
            )",[&name],|row|row.get(0))?
            };
            if !used {
                fs::remove_file(&dest)?;
            }
        }
        fs::remove_file(stage)?;
    }
    tx.commit()?;
    Ok(())
}

#[derive(Default)]
pub(super) struct Imports {
    pending: Vec<(PathBuf, PathBuf)>,
    remote: Option<Vec<(PathBuf, fs::Metadata)>>,
    committed: bool,
    preview: bool,
    preview_image: Option<String>,
}
impl Imports {
    pub(super) fn new(preview: bool, staged: bool) -> Self {
        Self {
            preview,
            remote: staged.then(Vec::new),
            pending: Vec::new(),
            committed: false,
            preview_image: None,
        }
    }
    pub(super) fn store_bytes(&mut self, dir: &Path, name: &str, bytes: &[u8]) -> Result<()> {
        if self.preview {
            return Ok(());
        }
        let dest = dir.join(name);
        // A staged replica has no local transaction that recovery can consult.
        // Keep rollback ownership in memory. After a crash the server may need the file.
        if let Some(files) = &mut self.remote {
            let mut temp = tempfile::NamedTempFile::new_in(dir)?;
            temp.write_all(bytes)?;
            temp.as_file().sync_all()?;
            let meta = temp.as_file().metadata()?;
            temp.persist_noclobber(&dest)?;
            files.push((dest, meta));
            return Ok(());
        }
        let stage = dir
            .parent()
            .ok_or("Missing library root")?
            .join(format!("{PREFIX}{name}"));
        let mut temp = fs::File::create_new(&stage)?;
        self.pending.push((stage.clone(), dest.clone()));
        temp.write_all(bytes)?;
        temp.sync_all()?;
        fs::hard_link(stage, dest)?;
        Ok(())
    }
    pub fn commit(mut self) {
        self.committed = true;
    }
}
impl Drop for Imports {
    fn drop(&mut self) {
        if !self.committed
            && let Some(files) = &self.remote
        {
            for (path, original) in files {
                if path.symlink_metadata().is_ok_and(|m| {
                    m.is_file() && m.dev() == original.dev() && m.ino() == original.ino()
                }) {
                    let _ = fs::remove_file(path);
                }
            }
        }
        for (stage, dest) in &self.pending {
            if !self.committed
                && same_file(stage, dest).unwrap_or(false)
                && fs::remove_file(dest).is_err()
            {
                continue;
            }
            let _ = fs::remove_file(stage);
        }
    }
}
pub(super) fn store(dir: &Path, uri: &str, imports: &mut Imports) -> Result<String> {
    store_webp(dir, &optimize(uri)?, imports)
}
pub(super) fn store_webp(dir: &Path, bytes: &[u8], imports: &mut Imports) -> Result<String> {
    let name = filename(bytes);
    let dest = dir.join(&name);
    if dest.try_exists()? {
        verified_bytes(dir, &name)?;
    } else if imports.preview {
        // A gallery edit introduces at most one new image.
        imports.preview_image = Some(name.clone());
    } else {
        imports.store_bytes(dir, &name, bytes)?;
    }
    Ok(name)
}

pub(super) fn prepare(
    images: &Path,
    names: &mut Vec<String>,
    crops: &mut Vec<Option<super::Crop>>,
    imports: &mut Imports,
) -> Result<()> {
    super::assets::check_crops(names, crops)?;
    for uri in names.iter_mut() {
        if uri.starts_with("data:") {
            *uri = store(images, uri, imports)?;
        } else if imports.preview_image.as_ref() != Some(uri) {
            verified_bytes(images, uri)?;
        }
    }

    let mut seen = std::collections::BTreeSet::new();
    // A newly encoded photo may already be in the saved gallery. Keep the first frame.
    let mut frames = std::mem::take(crops).into_iter();
    names.retain(|name| {
        let frame = frames.next();
        if !seen.insert(name.clone()) {
            return false;
        }
        if let Some(value) = frame {
            crops.push(value)
        }
        true
    });
    if crops.iter().all(Option::is_none) {
        crops.clear();
    }
    Ok(())
}

impl super::Library {
    pub fn prepare_cloud_photo(data: &str) -> Result<(String, String)> {
        let bytes = optimize(data)?;
        Ok((
            filename(&bytes),
            format!("data:image/webp;base64,{}", STANDARD.encode(bytes)),
        ))
    }
    pub fn cache_cloud_photo(&self, name: &str, bytes: &[u8]) -> Result<()> {
        if filename(bytes) != name {
            return Err("Invalid image file".into());
        }
        decode(bytes)?;
        let mut imports = Imports::default();
        store_webp(&self.root.join("images"), bytes, &mut imports)?;
        imports.commit();
        Ok(())
    }
}

#[test]
fn cloud_photo_round_trip_rejects_wrong_content() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let lib = super::Library::create(dir.path())?;
    let mut png = Cursor::new(Vec::new());
    DynamicImage::new_rgb8(8, 6).write_to(&mut png, ImageFormat::Png)?;
    let uri = format!(
        "data:image/png;base64,{}",
        STANDARD.encode(png.into_inner())
    );
    let (name, data) = super::Library::prepare_cloud_photo(&uri)?;
    let bytes = STANDARD.decode(data.strip_prefix("data:image/webp;base64,").unwrap())?;
    let path = dir.path().join("images").join(&name);
    assert!(lib.cache_cloud_photo(&name, b"wrong").is_err());
    assert!(!path.exists());
    lib.cache_cloud_photo(&name, &bytes)?;
    assert_eq!(fs::read(path)?, bytes);
    Ok(())
}
