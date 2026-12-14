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
    let mut reader = ImageReader::new(Cursor::new(&bytes)).with_guessed_format()?;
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

pub(super) fn read(dir: &Path, name: &str) -> Result<String> {
    load(dir, name, false)
}
pub(super) fn load(dir: &Path, name: &str, thumbnail: bool) -> Result<String> {
    let hash = name.strip_suffix(".webp").ok_or("Invalid attachment")?;
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid image path".into());
    }
    let file = dir.join(name);
    if !file.symlink_metadata()?.is_file() {
        return Err("Invalid image file".into());
    }
    let bytes = fs::read(file)?;
    if filename(&bytes) != name {
        return Err("Image checksum mismatch".into());
    }
    let bytes = if thumbnail {
        let img = image::load_from_memory_with_format(&bytes, ImageFormat::WebP)?;
        if img.width().max(img.height()) > 320 {
            let mut out = Cursor::new(Vec::new());
            img.thumbnail(320, 320)
                .write_to(&mut out, ImageFormat::WebP)?;
            out.into_inner()
        } else {
            bytes
        }
    } else {
        bytes
    };
    Ok(format!("data:image/webp;base64,{}", STANDARD.encode(bytes)))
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
            && let Some(hash) = name.strip_suffix(".webp")
            && hash.len() == 64
            && hash.bytes().all(|c| c.is_ascii_hexdigit())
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
        let dest = root.join("images").join(&name);
        if dest.try_exists()? && same_file(&stage, &dest)? {
            let used:bool=tx.query_row("SELECT EXISTS(
                SELECT 1 FROM components, json_each(components.document,'$.photos') AS photo WHERE photo.value=?1
                UNION ALL
                SELECT 1 FROM entries, json_each(entries.document,'$.photos') AS photo WHERE entries.kind='project' AND photo.value=?1
                UNION ALL
                SELECT 1 FROM changes, json_each(changes.document,'$.photos') AS photo WHERE photo.value=?1
            )",[&name],|row|row.get(0))?;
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
    committed: bool,
}
impl Imports {
    pub fn commit(mut self) {
        self.committed = true;
    }
}
impl Drop for Imports {
    fn drop(&mut self) {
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
    let bytes = optimize(uri)?;
    let name = filename(&bytes);
    let dest = dir.join(&name);
    if dest.try_exists()? {
        read(dir, &name)?;
    } else {
        let stage = dir
            .parent()
            .ok_or("Missing library root")?
            .join(format!("{PREFIX}{name}"));
        let mut temp = fs::File::create_new(&stage)?;
        imports.pending.push((stage.clone(), dest.clone()));
        temp.write_all(&bytes)?;
        temp.sync_all()?;
        fs::hard_link(stage, dest)?;
    }
    Ok(name)
}

pub(super) fn prepare(images: &Path, names: &mut Vec<String>, imports: &mut Imports) -> Result<()> {
    for uri in names.iter_mut() {
        if uri.starts_with("data:") {
            *uri = store(images, uri, imports)?;
        } else {
            read(images, uri)?;
        }
    }

    let mut seen = std::collections::BTreeSet::new();
    names.retain(|name| seen.insert(name.clone()));
    Ok(())
}
