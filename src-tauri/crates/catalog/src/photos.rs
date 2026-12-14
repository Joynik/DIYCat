use super::Result;
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Cursor, Write},
    path::Path,
};
use tempfile::NamedTempFile;

fn filename(bytes: &[u8]) -> String {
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

#[derive(Default)]
pub(super) struct Imports(Vec<std::path::PathBuf>);
impl Imports {
    pub fn commit(mut self) {
        self.0.clear();
    }
}
impl Drop for Imports {
    fn drop(&mut self) {
        for path in &self.0 {
            let _ = fs::remove_file(path);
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
        let mut temp = NamedTempFile::new_in(dir)?;
        temp.write_all(&bytes)?;
        temp.as_file().sync_all()?;
        let path = temp.into_temp_path();
        path.persist_noclobber(&dest)?;
        imports.0.push(dest);
    }
    Ok(name)
}
