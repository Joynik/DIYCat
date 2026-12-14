//! Store only operation names and safe error categories. Raw errors may contain user data.
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    os::unix::fs::OpenOptionsExt,
    path::Path,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
static LOCK: Mutex<()> = Mutex::new(());
const LIMIT: u64 = 1024 * 1024;

fn append(root: &Path, operation: &str, category: &str) -> io::Result<()> {
    let _guard = LOCK
        .lock()
        .map_err(|_| io::Error::other("Log lock unavailable"))?;
    let dir = root.join("logs");
    fs::create_dir_all(&dir)?;
    if !dir.symlink_metadata()?.is_dir() {
        return Err(io::Error::other("Invalid log directory"));
    }
    let path = dir.join("errors.log");
    if path.try_exists()? {
        let meta = path.symlink_metadata()?;
        if !meta.is_file() {
            return Err(io::Error::other("Invalid log path"));
        }
        if meta.len() >= LIMIT {
            fs::rename(&path, dir.join("errors.1.log"))?;
        }
    }
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(path)?;
    writeln!(
        file,
        "{time} DIYCat {} {operation} {category}",
        env!("CARGO_PKG_VERSION")
    )
}

pub fn report(operation: &'static str, error: &(dyn std::error::Error + 'static)) {
    let category = if let Some(io) = error.downcast_ref::<io::Error>() {
        format!("{:?} (os={:?})", io.kind(), io.raw_os_error())
    } else if error.is::<toml::de::Error>() {
        "InvalidToml".into()
    } else if error.is::<serde_json::Error>() {
        "InvalidJson".into()
    } else {
        match error.to_string().as_str() {
            "Choose an empty folder" => "FolderNotEmpty",
            "This component has changed. Reload the library before saving." => "RevisionConflict",
            "Invalid language or accent in diycat.toml" => "InvalidPreferences",
            "The configured folder contains a different library" => "WrongLibrary",
            "Invalid dimensions" => "InvalidDimensions",
            "Image checksum mismatch" => "ImageChecksumMismatch",
            _ => "OperationFailed",
        }
        .into()
    };
    if let Some(home) = std::env::home_dir() {
        let _ = append(&home.join(".config/diycat"), operation, &category);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rotates_into_one_previous_log() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        append(dir.path(), "test", "a")?;
        let path = dir.path().join("logs/errors.log");
        OpenOptions::new().write(true).open(&path)?.set_len(LIMIT)?;
        append(dir.path(), "test", "b")?;
        assert!(fs::read_to_string(path)?.ends_with("test b\n"));
        assert_eq!(
            dir.path().join("logs/errors.1.log").metadata()?.len(),
            LIMIT
        );
        Ok(())
    }
}
