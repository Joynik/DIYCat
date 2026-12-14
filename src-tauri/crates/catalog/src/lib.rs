//! Local library shared by the desktop app and the future CLI.
pub mod archive;
pub mod exchange;
mod ledger;
mod legacy;
mod media;
pub use media::MediaReport;
pub mod specs;
pub use ledger::{Entry, Kind, Line};
mod photos;
mod removal;
pub use removal::{Removal, Target};
use rusqlite::{Connection, OpenFlags, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

// Use SQLite time and stored creation dates, never client-provided timestamps.
fn timestamps(
    db: &Connection,
    component: bool,
    id: i64,
    revision: i64,
) -> Result<(Option<i64>, Option<i64>)> {
    let now: i64 = db.query_row("SELECT unixepoch()", [], |r| r.get(0))?;
    let created = if revision == 0 {
        Some(now)
    } else {
        let query = if component {
            "SELECT coalesce(json_extract(document,'$.createdAt'),(SELECT unixepoch(saved_at) FROM changes WHERE component_id=?1 AND revision=1)) FROM components WHERE id=?1"
        } else {
            "SELECT json_extract(document,'$.createdAt') FROM entries WHERE id=?"
        };
        db.query_row(query, [id], |r| r.get(0))?
    };
    Ok((created, Some(now)))
}

fn validate_slug(db: &Connection, slug: &str, id: i64, kind: &str) -> Result<()> {
    if slug.is_empty() {
        return Ok(());
    }
    if slug.len() > 180
        || !slug
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return Err("Invalid slug".into());
    }
    let uuid: String = db.query_row("SELECT uuid FROM library", [], |r| r.get(0))?;
    if slug.starts_with(&format!("diycat-{uuid}-")) {
        return Err("Reserved local identifier".into());
    }
    let duplicate = if kind == "component" {
        db.query_row("SELECT EXISTS(SELECT 1 FROM components WHERE id<>?1 AND json_extract(document,'$.slug')=?2)",params![id,slug],|r|r.get::<_,bool>(0))?
    } else {
        db.query_row("SELECT EXISTS(SELECT 1 FROM entries WHERE id<>?1 AND kind=?3 AND json_extract(document,'$.slug')=?2)",params![id,slug,kind],|r|r.get::<_,bool>(0))?
    };
    if duplicate {
        return Err("Slug already in use".into());
    }
    Ok(())
}
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
const DB: &str = "catalog.sqlite3";
const FOLDERS: [&str; 4] = ["images", "attachments", "datasheets", "thumbnails"];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    pub id: i64,
    pub revision: i64,
    #[serde(default)]
    pub created_at: Option<i64>,
    #[serde(default)]
    pub updated_at: Option<i64>,
    #[serde(default)]
    pub slug: String,
    pub name: String,
    pub full: String,
    pub model: String,
    pub article: String,
    pub category: String,
    pub maker: String,
    pub location: String,
    pub stock: i64,
    pub active: bool,
    pub status: String,
    pub favorite: bool,
    pub description: String,
    pub notes: String,
    pub specs: String,
    #[serde(default)]
    pub power: String,
    #[serde(default)]
    pub compatibility_notes: String,
    #[serde(default)]
    pub store_url: String,
    pub width: String,
    pub length: String,
    pub height: String,
    pub values: BTreeMap<String, String>,
    #[serde(default)]
    pub units: BTreeMap<String, String>,
    #[serde(default)]
    pub sign_before: BTreeMap<String, String>,
    #[serde(default)]
    pub sign_after: BTreeMap<String, String>,
    pub photos: Vec<String>,
    pub interfaces: Vec<String>,
}

pub struct Library {
    db: Connection,
    root: PathBuf,
}

fn initialize(db: &Connection) -> Result<()> {
    db.execute_batch("BEGIN IMMEDIATE;
        CREATE TABLE components (
          id INTEGER PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>0),
          name TEXT NOT NULL, category TEXT NOT NULL, document TEXT NOT NULL CHECK(json_valid(document))
        ) STRICT;
        CREATE INDEX by_category ON components(category,name);
        CREATE TABLE changes (
          component_id INTEGER NOT NULL REFERENCES components(id), revision INTEGER NOT NULL,
          saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, document TEXT NOT NULL,
          PRIMARY KEY(component_id,revision)
        ) STRICT;
        CREATE TABLE library (uuid TEXT PRIMARY KEY) STRICT;
        INSERT INTO library VALUES(lower(hex(randomblob(16))));
        PRAGMA user_version=1;
        COMMIT;")?;
    ledger::install(db)
}

impl Library {
    /// Create only in an empty directory. Never initialize a missing configured library.
    pub fn create(root: &Path) -> Result<Self> {
        if fs::read_dir(root)?.next().is_some() {
            return Err("Choose an empty folder".into());
        }
        let temp = tempfile::tempdir_in(root)?;
        let db = Connection::open(temp.path().join(DB))?;
        initialize(&db)?;
        drop(db);
        for dir in FOLDERS {
            fs::create_dir(root.join(dir))?;
        }
        fs::hard_link(temp.path().join(DB), root.join(DB))?;
        drop(temp);
        Self::open(root)
    }
    pub fn open(root: &Path) -> Result<Self> {
        for dir in FOLDERS {
            if !root.join(dir).symlink_metadata()?.is_dir() {
                return Err("Invalid library folder".into());
            }
        }
        let path = root.join(DB);
        if !path.symlink_metadata()?.is_file() {
            return Err("Expected a catalog file".into());
        }
        let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        db.pragma_update(None, "foreign_keys", true)?;
        db.pragma_update(None, "trusted_schema", false)?;
        let version = db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))?;
        if !matches!(version, 1 | 2) {
            return Err("Unsupported library format".into());
        }
        let mut lib = Self {
            db,
            root: root.to_owned(),
        };
        lib.uuid()?;
        if version == 1 {
            let temp = tempfile::tempdir_in(root)?;
            let copy = temp.path().join("before-v2.sqlite3");
            lib.db.execute(
                "VACUUM INTO ?",
                [copy.to_str().ok_or("Invalid backup path")?],
            )?;
            let target = root.join(format!(
                "before-v2-{}.sqlite3",
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)?
                    .as_nanos()
            ));
            fs::hard_link(copy, target)?;
            ledger::install(&lib.db)?;
        }
        photos::recover(root, &mut lib.db)?;
        Ok(lib)
    }
    pub fn uuid(&self) -> Result<String> {
        Ok(self
            .db
            .query_row("SELECT uuid FROM library", [], |r| r.get(0))?)
    }
    pub fn parts(&self) -> Result<Vec<Part>> {
        self.list(true)
    }
    pub fn photo(&self, name: &str, thumbnail: bool) -> Result<String> {
        photos::load(&self.root.join("images"), name, thumbnail)
    }
    pub fn cards(&self) -> Result<Vec<Part>> {
        self.list(false)
    }
    fn list(&self, load: bool) -> Result<Vec<Part>> {
        let mut q = self
            .db
            .prepare("SELECT document FROM components ORDER BY id DESC")?;
        let rows = q.query_map([], |r| r.get::<_, String>(0))?;
        let stock = ledger::balances(&self.db)?;
        let mut result = Vec::new();
        for row in rows {
            let mut part: Part = serde_json::from_str(&row?)?;
            part.stock = stock.get(&part.id).copied().unwrap_or_default();
            if load {
                for name in &mut part.photos {
                    *name = photos::read(&self.root.join("images"), name)?;
                }
            }
            result.push(part);
        }
        Ok(result)
    }
    pub fn history(&self, id: i64) -> Result<Vec<Part>> {
        let mut q = self
            .db
            .prepare("SELECT document FROM changes WHERE component_id=? ORDER BY revision DESC")?;
        let mut result = Vec::new();
        for row in q.query_map([id], |r| r.get::<_, String>(0))? {
            result.push(serde_json::from_str(&row?)?);
        }
        Ok(result)
    }
    pub fn validate(mut part: Part) -> Result<Part> {
        part.name = part.name.trim().to_owned();
        if part.name.is_empty()
            || part.name.chars().count() > 180
            || part.category.trim().is_empty()
        {
            return Err("Check the component name and category".into());
        }
        for size in [&part.width, &part.length, &part.height] {
            if !size.is_empty() && !size.parse::<f64>().is_ok_and(|v| v.is_finite() && v >= 0.0) {
                return Err("Invalid dimensions".into());
            }
        }
        Ok(part)
    }
    pub fn save(&mut self, part: Part) -> Result<Part> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut imports = photos::Imports::default();
        let saved = Self::write_part(&tx, &self.root, part, &mut imports, true)?;
        tx.commit()?;
        imports.commit();
        Ok(saved)
    }
    fn write_part(
        tx: &Connection,
        root: &std::path::Path,
        part: Part,
        imports: &mut crate::photos::Imports,
        inline: bool,
    ) -> Result<Part> {
        let mut part = Self::validate(part)?;

        validate_slug(tx, &part.slug, part.id, "component")?;
        specs::apply(tx, &mut part)?;
        if part.id == -1 && part.revision == 0 {
            part.id = crate::removal::next_component(tx)?;
        } else if part.revision < 1
            || !tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM components WHERE id=? AND revision=?)",
                params![part.id, part.revision],
                |r| r.get::<_, bool>(0),
            )?
        {
            return Err("This component has changed. Reload the library before saving.".into());
        }
        let stock = ledger::balances(tx)?
            .get(&part.id)
            .copied()
            .unwrap_or_default();
        if part.stock != stock {
            return Err("Stock is read-only or has changed".into());
        }
        part.stock = 0;
        (part.created_at, part.updated_at) = timestamps(tx, true, part.id, part.revision)?;
        part.revision += 1;
        let images = root.join("images");

        photos::prepare(&images, &mut part.photos, imports)?;
        let json = serde_json::to_string(&part)?;
        tx.execute("INSERT INTO components VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,name=excluded.name,category=excluded.category,document=excluded.document",params![part.id,part.revision,part.name,part.category,json])?;
        tx.execute(
            "INSERT INTO changes(component_id,revision,document) VALUES(?,?,?)",
            params![part.id, part.revision, json],
        )?;
        if inline {
            for name in &mut part.photos {
                *name = photos::read(&images, name)?;
            }
        }
        part.stock = stock;
        Ok(part)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{Engine, engine::general_purpose::STANDARD};
    use std::io::Cursor;

    fn memory() -> Result<Library> {
        let db = Connection::open_in_memory()?;
        initialize(&db)?;
        Ok(Library {
            db,
            root: PathBuf::new(),
        })
    }
    fn sensor() -> Part {
        Part {
            id: -1,
            name: " BME280 ".into(),
            category: "Sensors".into(),
            active: true,
            ..Default::default()
        }
    }
    #[test]
    fn rejects_invalid_input_before_inserting() -> Result<()> {
        let mut lib = memory()?;
        for part in [
            Part {
                category: String::new(),
                ..sensor()
            },
            Part {
                width: "NaN".into(),
                ..sensor()
            },
            Part {
                stock: 1,
                ..sensor()
            },
        ] {
            assert!(lib.save(part).is_err())
        }
        assert!(lib.parts()?.is_empty());
        Ok(())
    }
    #[test]
    fn rejects_stale_revisions_and_records_only_commits() -> Result<()> {
        let mut lib = memory()?;
        let first = lib.save(sensor())?;
        assert_eq!(first.name, "BME280");
        let second = lib.save(Part {
            favorite: true,
            ..first.clone()
        })?;
        assert_eq!(second.revision, 2);
        assert!(lib.save(first).is_err());
        assert!(lib.parts()?[0].favorite);
        assert_eq!(
            lib.db
                .query_row("SELECT count(*) FROM changes", [], |r| r.get::<_, i64>(0))?,
            2
        );
        Ok(())
    }
    #[test]
    fn legacy_card_defaults_and_new_metadata_roundtrip() -> Result<()> {
        let mut raw = serde_json::to_value(sensor())?;
        for name in ["power", "compatibilityNotes", "storeUrl"] {
            raw.as_object_mut().unwrap().remove(name);
        }
        let mut part: Part = serde_json::from_value(raw)?;
        assert!(
            part.power.is_empty()
                && part.compatibility_notes.is_empty()
                && part.store_url.is_empty()
        );
        part.power = "5 V".into();
        part.compatibility_notes = "Use adapter".into();
        part.store_url = "https://example.com/item".into();
        let mut lib = memory()?;
        let saved = lib.save(part)?;
        let card = &lib.cards()?[0];
        assert_eq!(card.power, "5 V");
        assert_eq!(card.compatibility_notes, "Use adapter");
        assert_eq!(
            lib.history(saved.id)?[0].store_url,
            "https://example.com/item"
        );
        Ok(())
    }
    #[test]
    fn never_replaces_a_missing_or_existing_database() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        assert!(Library::open(tmp.path()).is_err());
        assert!(!tmp.path().join(DB).exists());
        let lib = Library::create(tmp.path())?;
        assert!(Library::create(tmp.path()).is_err());
        assert_eq!(lib.uuid()?, Library::open(tmp.path())?.uuid()?);
        Ok(())
    }
    #[test]
    fn persists_webp_and_reopens_with_relative_paths() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        let mut png = Cursor::new(Vec::new());
        image::DynamicImage::new_rgb8(2100, 21).write_to(&mut png, image::ImageFormat::Png)?;
        let uri = format!(
            "data:image/png;base64,{}",
            STANDARD.encode(png.into_inner())
        );
        assert!(
            lib.save(Part {
                photos: vec![uri.clone(), "invalid".into()],
                ..sensor()
            })
            .is_err()
        );
        assert_eq!(fs::read_dir(tmp.path().join("images"))?.count(), 0);
        let saved = lib.save(Part {
            photos: vec![uri],
            ..sensor()
        })?;
        drop(lib);
        let lib = Library::open(tmp.path())?;
        let key = &lib.cards()?[0].photos[0];
        let preview = lib.photo(key, true)?;
        let bytes = STANDARD.decode(preview.strip_prefix("data:image/webp;base64,").unwrap())?;
        assert_eq!(image::load_from_memory(&bytes)?.width(), 320);
        let photo = &lib.parts()?[0].photos[0];
        assert_eq!(photo, &saved.photos[0]);
        let bytes = STANDARD.decode(photo.strip_prefix("data:image/webp;base64,").unwrap())?;
        assert_eq!(image::load_from_memory(&bytes)?.width(), 2000);
        assert_eq!(fs::read_dir(tmp.path().join("images"))?.count(), 1);
        Ok(())
    }
    #[test]
    fn interrupted_import_keeps_history_and_unrelated_files() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path();
        let mut lib = Library::create(root)?;
        let mut png = Cursor::new(Vec::new());
        image::DynamicImage::new_rgb8(2, 2).write_to(&mut png, image::ImageFormat::Png)?;
        let uri = format!(
            "data:image/png;base64,{}",
            STANDARD.encode(png.into_inner())
        );
        let images = root.join("images");
        let mut imports = photos::Imports::default();
        let name = photos::store(&images, &uri, &mut imports)?;
        std::mem::forget(imports);
        drop(lib);
        lib = Library::open(root)?;
        assert!(!images.join(&name).exists());
        let card = lib.save(Part {
            photos: vec![uri],
            ..sensor()
        })?;
        lib.save(Part {
            photos: vec![],
            ..card
        })?;
        let marker = root.join(format!(".diycat-import-{name}"));
        fs::hard_link(images.join(&name), &marker)?;
        let other = format!("{}.webp", "a".repeat(64));
        fs::write(images.join(&other), "unrelated")?;
        fs::write(root.join(format!(".diycat-import-{other}")), "interrupted")?;
        drop(lib);
        let reopened = Library::open(root)?;
        assert!(!marker.exists());
        assert!(reopened.photo(&name, false).is_ok());
        assert_eq!(fs::read_to_string(images.join(other))?, "unrelated");
        Ok(())
    }
    #[test]
    #[ignore = "Builds 10,000 synthetic WebP files for the catalog audit"]
    fn large_photo_library_opens_without_embedding_images() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let tx = lib.db.transaction()?;
        for id in 1..=10_000 {
            let mut png = image::RgbImage::new(8, 8);
            png.put_pixel(0, 0, image::Rgb([id as u8, (id >> 8) as u8, 42]));
            let mut bytes = std::io::Cursor::new(Vec::new());
            png.write_to(&mut bytes, image::ImageFormat::WebP)?;
            let key = super::photos::filename(bytes.get_ref());
            std::fs::write(root.path().join("images").join(&key), bytes.into_inner())?;
            let part = Part {
                id,
                revision: 1,
                name: format!("Test {id}"),
                photos: vec![key],
                ..sensor()
            };
            tx.execute(
                "INSERT INTO components VALUES(?1,1,?2,?3,?4)",
                params![id, part.name, part.category, serde_json::to_string(&part)?],
            )?;
        }
        tx.commit()?;
        drop(lib);
        let now = std::time::Instant::now();
        let lib = Library::open(root.path())?;
        let cards = lib.cards()?;
        let size = serde_json::to_vec(&cards)?.len();
        eprintln!(
            "Open, list and serialize: {:?}, {size} bytes",
            now.elapsed()
        );
        assert_eq!(cards.len(), 10000);
        assert!(cards.iter().all(|c| c.photos[0].ends_with(".webp")));
        assert!(
            lib.photo(&cards[0].photos[0], true)?
                .starts_with("data:image/")
        );
        Ok(())
    }
    #[test]
    fn invalid_photo_rolls_back_edit() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        let old = lib.save(sensor())?;
        assert!(
            lib.save(Part {
                photos: vec!["data:image/png;base64,AA==".into()],
                ..old
            })
            .is_err()
        );
        assert_eq!(lib.parts()?[0].revision, 1);
        assert!(photos::read(tmp.path(), "../catalog.sqlite3").is_err());
        Ok(())
    }
}
