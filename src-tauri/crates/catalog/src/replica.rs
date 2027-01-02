//! Transfer only known catalog rows. Remote responses never supply SQL or SQLite files.
use super::{Library, Result, initialize};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde_json::Value;
use sha2::{Digest, Sha256};

const TABLES: [(&str, &str); 6] = [
    ("components", "id,revision,name,category,document"),
    ("changes", "component_id,revision,saved_at,document"),
    ("entries", "id,revision,kind,document"),
    ("project_changes", "project_id,revision,document"),
    ("positions", "entry_id,component_id,quantity,movement"),
    ("removal_state", "id,component,entry,generation"),
];
pub(super) fn snapshot(db: &Connection) -> Result<String> {
    let mut data = serde_json::Map::new();
    for (table, columns) in TABLES {
        if table == "removal_state" && super::removal::generation(db)? == 0 {
            continue;
        }
        if table == "project_changes" && !db.table_exists(None, table)? {
            continue;
        }
        let sort = columns.split(',').take(2).collect::<Vec<_>>().join(",");
        let sql =
            format!("SELECT json_group_array(json_array({columns}) ORDER BY {sort}) FROM {table}");
        let rows: String = db.query_row(&sql, [], |r| r.get(0))?;
        data.insert(table.into(), serde_json::from_str(&rows)?);
    }
    Ok(serde_json::to_string(&data)?)
}
fn apply(db: &Connection, data: &str) -> Result<()> {
    let rows: Value = serde_json::from_str(data)?;
    for (table, _) in TABLES.iter().rev() {
        if *table == "project_changes" {
            db.execute_batch("DROP TABLE IF EXISTS project_changes")?;
        } else if *table == "removal_state" {
            if super::removal::generation(db)? > 0 {
                db.execute_batch("DROP TABLE removal_state")?;
            }
        } else {
            db.execute(&format!("DELETE FROM {table}"), [])?;
        }
    }
    for (table, columns) in TABLES {
        if table == "removal_state" {
            if rows.get(table).is_none() {
                continue;
            }
            db.execute_batch(super::removal::INSTALL)?;
        }
        if table == "project_changes" {
            if rows.get(table).is_none() {
                continue;
            }
            db.execute_batch(super::project_history::INSTALL)?;
        }
        if !rows[table].is_array() {
            return Err("Invalid catalog data".into());
        }
        let fields = columns
            .split(',')
            .enumerate()
            .map(|(i, _)| format!("json_extract(value,'$[{i}]')"))
            .collect::<Vec<_>>()
            .join(",");
        db.execute(
            &format!("INSERT INTO {table}({columns}) SELECT {fields} FROM json_each(?)"),
            [rows[table].to_string()],
        )?;
    }
    if snapshot(db)? != data {
        return Err("Invalid catalog data".into());
    }
    Ok(())
}
pub fn digest(data: &str) -> String {
    Sha256::digest(data.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
pub enum Publication {
    Confirmed,
    // The server may already reference the new files.
    Unknown,
}

impl Library {
    pub fn storage_key(&self) -> Result<String> {
        Ok(Self::archive_key(&self.uuid()?, &self.root))
    }
    pub fn replica(&self) -> Result<String> {
        let tx = self.db.unchecked_transaction()?;
        snapshot(&tx)
    }
    pub fn replica_base(&self, host: &str) -> Result<Option<String>> {
        if !self.db.table_exists(None, "replica_cursor")? {
            return Ok(None);
        }
        Ok(self
            .db
            .query_row(
                "SELECT digest FROM replica_cursor WHERE host=?",
                [host],
                |r| r.get(0),
            )
            .optional()?)
    }
    pub fn stage_replica(&self, data: &str) -> Result<Self> {
        let db = Connection::open_in_memory()?;
        db.pragma_update(None, "foreign_keys", true)?;
        initialize(&db)?;
        db.execute("UPDATE library SET uuid=?", [self.uuid()?])?;
        apply(&db, data)?;
        let staged = Self {
            db,
            root: self.root.clone(),
            staged_files: Some(Vec::new()),
        };
        super::archive::verify_snapshot(&staged, None)?;
        Ok(staged)
    }
    /// A confirmed rejection rolls back new files. A missing response leaves them available for pull.
    pub fn publish_replica(
        &mut self,
        host: &str,
        base: &str,
        mut stage: Self,
        publish: impl FnOnce(&str) -> Result<Publication>,
    ) -> Result<()> {
        let files = stage
            .staged_files
            .take()
            .ok_or("Expected a staged replica")?;
        let data = stage.replica()?;
        self.commit_replica(host, base, &data, || {
            let outcome = publish(&data)?;
            for batch in files {
                batch.commit();
            }
            if matches!(outcome, Publication::Unknown) {
                return Err("Service unavailable".into());
            }
            Ok(())
        })
    }
    pub fn commit_replica(
        &mut self,
        host: &str,
        base: &str,
        data: &str,
        publish: impl FnOnce() -> Result<()>,
    ) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if digest(&snapshot(&tx)?) != base {
            return Err("Library changed".into());
        }
        let next = digest(data);
        if next != base {
            apply(&tx, data)?;
        }
        tx.execute_batch("CREATE TABLE IF NOT EXISTS replica_cursor(host TEXT PRIMARY KEY,digest TEXT NOT NULL) STRICT")?;
        tx.execute(
            "INSERT OR REPLACE INTO replica_cursor VALUES(?,?)",
            [host, &next],
        )?;
        publish()?;
        tx.commit()?;
        Ok(())
    }
}

#[test]
fn publish_failure_does_not_replace_local_rows() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut live = Library::create(dir.path())?;
    let original = live.replica()?;
    let mut staged = live.stage_replica(&original)?;
    staged.save_entry(serde_json::from_value(
        serde_json::json!({"id":-1,"revision":0,"kind":"note","name":"draft"}),
    )?)?;
    let next = staged.replica()?;
    let base = digest(&original);
    assert!(
        live.commit_replica("one", &base, &next, || Err("network".into()))
            .is_err()
    );
    assert_eq!(live.replica()?, original);
    live.commit_replica("one", &base, &next, || Ok(()))?;
    assert_eq!(live.entries()?[0].name, "draft");
    assert!(
        live.commit_replica("one", &base, &original, || Ok(()))
            .is_err()
    );
    assert_eq!(live.replica_base("one")?, Some(digest(&next)));
    Ok(())
}

#[test]
fn rejected_publication_discards_new_files() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut live = Library::create(dir.path())?;
    let original = live.replica()?;
    let mut stage = live.stage_replica(&original)?;
    let project = stage.save_entry(serde_json::from_value(serde_json::json!({
        "id":-1,"revision":0,"kind":"project","name":"Bench",
        "documents":[{"name":"plan.txt","size":3,"key":"data:;base64,YWJj"}]
    }))?)?;
    let path = dir
        .path()
        .join("attachments")
        .join(&project.documents[0].key);
    assert!(path.is_file());
    let rejected =
        live.publish_replica("one", &digest(&original), stage, |_| Err("conflict".into()));
    assert_eq!(rejected.unwrap_err().to_string(), "conflict");

    assert_eq!(live.replica()?, original);
    assert!(!path.exists());
    let mut retry = live.stage_replica(&original)?;
    let mut retry_project = project;
    retry_project.id = -1;
    retry_project.revision = 0;
    retry_project.documents[0].key = "data:;base64,YWJj".into();
    retry.save_entry(retry_project)?;
    live.publish_replica("one", &digest(&original), retry, |_| {
        Ok(Publication::Confirmed)
    })?;
    assert_eq!(std::fs::read(path)?, b"abc");
    assert_eq!(live.entries()?[0].documents.len(), 1);
    Ok(())
}

#[test]
fn lost_response_preserves_files_for_the_next_pull() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut live = Library::create(dir.path())?;
    let original = live.replica()?;
    let mut stage = live.stage_replica(&original)?;
    let project = stage.save_entry(serde_json::from_value(serde_json::json!({
        "id":-1,"revision":0,"kind":"project","name":"Bench",
        "documents":[{"name":"plan.txt","size":3,"key":"data:;base64,YWJj"}]
    }))?)?;
    let mut remote = String::new();
    let base = digest(&original);
    let result = live.publish_replica("one", &base, stage, |next| {
        remote = next.to_owned();
        Ok(Publication::Unknown)
    });
    assert!(result.is_err());
    assert_eq!(live.replica()?, original);
    live.commit_replica("one", &base, &remote, || Ok(()))?;
    assert!(
        dir.path()
            .join("attachments")
            .join(&project.documents[0].key)
            .is_file()
    );
    Ok(())
}
