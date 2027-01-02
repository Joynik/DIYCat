//! Consistent SQLite snapshot plus immutable media, published after verification.
use super::{DB, FOLDERS, Library, Result};
use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

fn checksum(path: &Path) -> Result<String> {
    let mut hash = Sha256::new();
    let mut reader = File::open(path)?;
    let mut buffer = [0u8; 65536];
    loop {
        let n = reader.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    Ok(hash.finalize().iter().map(|v| format!("{v:02x}")).collect())
}

fn valid(name: &str) -> bool {
    if name == DB {
        return true;
    }
    let Some((folder, base)) = name.split_once('/') else {
        return false;
    };
    FOLDERS[..3].contains(&folder)
        && !base.is_empty()
        && !base.starts_with('.')
        && !base.contains(['/', '\\', ':', '\0'])
}

fn read_archive(file: &Path, dir: &Path) -> Result<String> {
    let mut archive = ZipArchive::new(File::open(file)?)?;
    let mut manifest = String::new();
    archive
        .by_name("manifest.json")?
        .take(16 * 1024 * 1024)
        .read_to_string(&mut manifest)?;
    let expected: BTreeMap<String, String> = serde_json::from_str(&manifest)?;
    if !expected.contains_key(DB) || archive.len() != expected.len() + 1 {
        return Err("Invalid backup manifest".into());
    }
    for folder in FOLDERS {
        fs::create_dir(dir.join(folder))?;
    }
    for (name, digest) in expected {
        if !valid(&name) {
            return Err("Invalid backup path".into());
        }
        let mut source = archive.by_name(&name)?;
        if source.compression() != zip::CompressionMethod::Stored {
            return Err("Unsupported backup format".into());
        }
        let path = dir.join(name);
        let mut out = File::create_new(&path)?;
        io::copy(&mut source, &mut out)?;
        out.sync_all()?;
        if checksum(&path)? != digest {
            return Err("Backup checksum mismatch".into());
        }
    }
    let db = Connection::open_with_flags(dir.join(DB), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.pragma_update(None, "trusted_schema", false)?;
    let check: String = db.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    if check != "ok"
        || db.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)",
            [],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err("Damaged database".into());
    }
    let lib = Library {
        db,
        root: dir.to_owned(),
        staged_files: None,
    };
    verify_snapshot(&lib, Some(dir))?;
    for name in super::media::references(&lib.db)? {
        super::photos::verify(&dir.join("images"), &name)?;
    }
    lib.uuid()
}

pub(super) fn verify_snapshot(lib: &Library, files: Option<&Path>) -> Result<()> {
    let db = &lib.db;
    if db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))? != 2 {
        return Err("Unsupported library format".into());
    }
    let uuid = lib.uuid()?;
    if uuid.len() != 32
        || !uuid.bytes().all(|b| b.is_ascii_hexdigit())
        || db.query_row("SELECT count(*) FROM library", [], |r| r.get::<_, i64>(0))? != 1
    {
        return Err("Invalid library ID".into());
    }
    for sql in [
        "SELECT 1 FROM components WHERE id IS NOT json_extract(document,'$.id') OR revision IS NOT json_extract(document,'$.revision') OR name IS NOT json_extract(document,'$.name') OR category IS NOT json_extract(document,'$.category')",
        "SELECT 1 FROM changes WHERE component_id IS NOT json_extract(document,'$.id') OR revision IS NOT json_extract(document,'$.revision')",
        "SELECT 1 FROM entries WHERE id IS NOT json_extract(document,'$.id') OR revision IS NOT json_extract(document,'$.revision') OR kind IS NOT json_extract(document,'$.kind')",
        "SELECT 1 FROM entries e WHERE kind='expense' AND NOT EXISTS(SELECT 1 FROM entries p WHERE p.kind='project' AND p.id=json_extract(e.document,'$.project'))",
        "SELECT 1 FROM stock WHERE balance<0 OR balance>9007199254740991",
    ] {
        if db.prepare(sql)?.exists([])? {
            return Err("Inconsistent library documents".into());
        }
    }
    let mut verified = super::assets::Verified::default();
    for table in ["components", "changes"] {
        let mut q = db.prepare(&format!("SELECT document FROM {table}"))?;
        for doc in q.query_map([], |r| r.get::<_, String>(0))? {
            let part = serde_json::from_str::<super::Part>(&doc?)?;
            super::assets::check_crops(&part.photos, &part.crops)?;
            for name in &part.photos {
                super::photos::check_name(name)?;
            }
            verified.check(files, &part.documents)?;
        }
    }
    super::project_history::verify(db)?;
    lib.category_rules()?;
    let mut q = db.prepare("SELECT document FROM entries")?;
    let mut positions =
        db.prepare("SELECT component_id,quantity,movement FROM positions WHERE entry_id=?")?;
    for row in q.query_map([], |r| r.get::<_, String>(0))? {
        let entry: super::Entry = serde_json::from_str(&row?)?;
        entry.check_organizers()?;
        if entry.kind != super::Kind::Project
            && (!entry.documents.is_empty() || !entry.crops.is_empty())
        {
            return Err("Invalid document".into());
        }
        super::assets::check_crops(&entry.photos, &entry.crops)?;
        for name in &entry.photos {
            super::photos::check_name(name)?;
        }
        verified.check(files, &entry.documents)?;
        let movement = super::ledger::movement(db, &entry)?;
        let mut expected = super::ledger::quantities(&entry)?;
        let mut rows = positions.query([entry.id])?;
        while let Some(row) = rows.next()? {
            if expected.remove(&row.get::<_, i64>(0)?) != Some(row.get::<_, i64>(1)?)
                || movement != row.get::<_, i64>(2)?
            {
                return Err("Inconsistent stock movement".into());
            }
        }
        if !expected.is_empty() {
            return Err("Missing stock movement".into());
        }
    }
    Ok(())
}

pub fn restore(archive: &Path, parent: &Path) -> Result<PathBuf> {
    let dest = parent.join("DIYCat Library");
    if dest.try_exists()? {
        return Err("Choose a folder without a DIYCat Library subfolder".into());
    }
    let temp = tempfile::tempdir_in(parent)?;
    read_archive(archive, temp.path())?;
    fs::rename(temp.path(), &dest)?;
    Ok(dest)
}

impl Library {
    pub fn revision(&self) -> Result<String> {
        let tx = self.db.unchecked_transaction()?;
        Self::version(&tx)
    }
    pub fn snapshot(&self) -> Result<(String, Vec<super::Part>, Vec<super::Entry>)> {
        let tx = self.db.unchecked_transaction()?;
        Ok((Self::version(&tx)?, self.cards()?, self.entries()?))
    }
    fn version(tx: &Connection) -> Result<String> {
        let counts: String = tx.query_row(
            "SELECT (SELECT COUNT(*) FROM changes)||'-'||
             (SELECT coalesce(SUM(revision),0) FROM entries)",
            [],
            |r| r.get(0),
        )?;
        let generation = super::removal::generation(tx)?;
        Ok(if generation == 0 {
            counts
        } else {
            format!("{counts}-{generation}")
        })
    }
    /// Copies share their database ID but have separate backup histories.
    pub fn archive_key(uuid: &str, path: &Path) -> String {
        let root = path.canonicalize().unwrap_or_else(|_| path.to_owned());
        let digest = Sha256::digest(root.as_os_str().as_encoded_bytes());
        let tag: String = digest[..12].iter().map(|v| format!("{v:02x}")).collect();
        format!("{uuid}-{tag}")
    }
    pub fn archive(&self, folder: &Path) -> Result<PathBuf> {
        if folder
            .canonicalize()?
            .starts_with(self.root.canonicalize()?)
        {
            return Err("Select a backup folder outside the library".into());
        }
        let uuid = self.uuid()?;
        if uuid.len() != 32 || !uuid.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Invalid library ID".into());
        }
        let stage = tempfile::tempdir_in(&self.root)?;
        let db = stage.path().join(DB);
        self.db
            .execute("VACUUM INTO ?", [db.to_str().ok_or("Invalid path")?])?;
        let mut files = vec![(DB.to_string(), db)];
        for folder in &FOLDERS[..3] {
            for item in fs::read_dir(self.root.join(folder))? {
                let item = item?;
                let base = item
                    .file_name()
                    .into_string()
                    .map_err(|_| "Unsupported filename")?;
                if base.starts_with('.') {
                    continue;
                }
                let name = format!("{folder}/{base}");
                if !valid(&name) || !item.file_type()?.is_file() {
                    return Err("Unsupported attachment".into());
                }
                files.push((name, item.path()));
            }
        }
        let mut temp = tempfile::NamedTempFile::new_in(folder)?;
        let mut zip = ZipWriter::new(temp.as_file_mut());
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        let mut manifest = BTreeMap::new();
        for (name, path) in files {
            zip.start_file(&name, options)?;
            io::copy(&mut File::open(&path)?, &mut zip)?;
            manifest.insert(name, checksum(&path)?);
        }
        zip.start_file("manifest.json", options)?;
        zip.write_all(&serde_json::to_vec(&manifest)?)?;
        zip.finish()?.sync_all()?;
        let verify = tempfile::tempdir_in(stage.path())?;
        if read_archive(temp.path(), verify.path())? != uuid {
            return Err("Backup identity mismatch".into());
        }
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_millis();
        let key = Self::archive_key(&uuid, &self.root);
        let dest = folder.join(format!("DIYCat-{key}-{timestamp}.zip"));
        temp.persist_noclobber(&dest)?;
        Ok(dest)
    }
    pub fn relocate_copy(&self, parent: &Path) -> Result<PathBuf> {
        if parent
            .canonicalize()?
            .starts_with(self.root.canonicalize()?)
        {
            return Err("Choose another folder".into());
        }
        let stage = tempfile::tempdir_in(parent)?;
        let archive = self.archive(stage.path())?;
        restore(&archive, parent)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ordered_references_are_unique_and_revision_checked() -> Result<()> {
        let source = tempfile::tempdir()?;
        let mut lib = Library::create(source.path())?;
        let row: crate::Entry = serde_json::from_value(serde_json::json!({
            "kind":"reference","name":"groups","id":-1,"revision":0,"fields":["Power","Audio"]
        }))?;
        let saved = lib.save_entry(row.clone())?;
        assert!(lib.save_entry(row).is_err());
        let mut edit = saved.clone();
        edit.fields.push("audio".into());
        assert!(lib.save_entry(edit.clone()).is_err());
        edit.fields.pop();
        edit.fields.reverse();
        lib.save_entry(edit)?;
        assert!(lib.save_entry(saved).is_err());
        assert_eq!(lib.entries()?[0].fields, ["Audio", "Power"]);
        Ok(())
    }

    #[test]
    fn project_images_roll_back_and_restore_in_order() -> Result<()> {
        use base64::{Engine, engine::general_purpose::STANDARD};
        let source = tempfile::tempdir()?;
        let target = tempfile::tempdir()?;
        let mut lib = Library::create(source.path())?;
        let mut row: crate::Entry = serde_json::from_value(serde_json::json!({
            "kind":"project","name":"Example","id":-1,"revision":0
        }))?;
        for size in [2, 3] {
            let mut png = std::io::Cursor::new(Vec::new());
            image::DynamicImage::new_rgb8(size, size)
                .write_to(&mut png, image::ImageFormat::Png)?;
            row.photos.push(format!(
                "data:image/png;base64,{}",
                STANDARD.encode(png.into_inner())
            ));
        }
        row.photos.push("../invalid".into());
        assert!(lib.save_entry(row.clone()).is_err());
        assert!(lib.entries()?.is_empty());
        assert_eq!(fs::read_dir(source.path().join("images"))?.count(), 0);
        row.photos.pop();
        let mut project = lib.save_entry(row)?;
        assert_eq!(project.photos.len(), 2);
        project.photos.reverse();
        lib.save_entry(project.clone())?;
        lib.save_entry(serde_json::from_value(serde_json::json!({
            "kind":"reference","name":"locations","id":-1,"revision":0,"fields":["B","A"]
        }))?)?;
        let copy = Library::open(&restore(&lib.archive(target.path())?, target.path())?)?;
        let entries = copy.entries()?;
        assert_eq!(entries[0].fields, ["B", "A"]);
        assert_eq!(entries[1].photos, project.photos);
        for name in &project.photos {
            assert!(copy.photo(name, false)?.starts_with("data:image/webp;"));
        }
        Ok(())
    }

    #[test]
    fn complete_snapshot_roundtrip_and_no_overwrite() -> Result<()> {
        let source = tempfile::tempdir()?;
        let target = tempfile::tempdir()?;
        let mut lib = Library::create(source.path())?;
        lib.save_entry(serde_json::from_value(serde_json::json!({"id":-1,"revision":0,"kind":"category","name":"C","fields":["Voltage"]}))?)?;
        lib.save_card(crate::Part {
            id: -1,
            name: "A".into(),
            category: "C".into(),
            ..Default::default()
        })?;
        fs::write(source.path().join("datasheets/test.pdf"), "test")?;
        assert!(lib.archive(source.path()).is_err());
        let zip = lib.archive(target.path())?;
        let copy = restore(&zip, target.path())?;
        assert_eq!(Library::open(&copy)?.cards()?[0].name, "A");
        assert_eq!(Library::open(&copy)?.entries()?[0].fields, ["Voltage"]);
        assert_eq!(
            fs::read_to_string(copy.join("datasheets/test.pdf"))?,
            "test"
        );
        assert!(restore(&zip, target.path()).is_err());
        let other = tempfile::tempdir()?;
        let moved = lib.relocate_copy(other.path())?;
        assert_eq!(Library::open(&moved)?.uuid()?, lib.uuid()?);
        assert!(source.path().join(DB).exists());
        Ok(())
    }

    #[test]
    fn bad_archive_cannot_publish_a_library() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let path = tmp.path().join("broken.zip");
        fs::write(&path, "broken")?;
        assert!(restore(&path, tmp.path()).is_err());
        assert!(!tmp.path().join("DIYCat Library").exists());
        assert!(!valid("images/../settings"));
        Ok(())
    }
}
