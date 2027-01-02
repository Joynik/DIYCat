//! Keep project deltas separate from the startup query and from attachment storage.
use super::{Entry, Library, Result};
use rusqlite::{Connection, params};
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub(super) const INSTALL: &str = "CREATE TABLE IF NOT EXISTS project_changes(
 project_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, document TEXT NOT NULL CHECK(json_valid(document)),
 PRIMARY KEY(project_id,revision)) STRICT;";

pub(super) fn record(db: &Connection, next: &Entry) -> Result<()> {
    let doc: String = db.query_row("SELECT document FROM entries WHERE id=?", [next.id], |r| {
        r.get(0)
    })?;
    let before: Entry = serde_json::from_str(&doc)?;
    let mut changes = Vec::new();
    for (key, a, b) in [
        ("name", &before.name, &next.name),
        ("status", &before.status, &next.status),
        ("group", &before.group, &next.group),
        ("date", &before.date, &next.date),
    ] {
        if a != b {
            changes.push(json!([key, a, b]));
        }
    }
    if before.inactive != next.inactive {
        changes.push(json!(["inactive", before.inactive, next.inactive]));
    }
    if before.notes != next.notes {
        changes.push(json!(["notes"]));
    }
    if before.photos != next.photos
        || serde_json::to_value((&before.crops, &before.documents))?
            != serde_json::to_value((&next.crops, &next.documents))?
    {
        changes.push(json!(["files"]));
    }
    let mut amounts = BTreeMap::new();
    for (i, entry) in [&before, next].iter().enumerate() {
        for line in &entry.lines {
            let pair = amounts.entry(line.component).or_insert([0_i64; 2]);
            pair[i] = pair[i]
                .checked_add(line.quantity)
                .ok_or("Invalid quantity")?;
        }
    }
    let mut query = db.prepare("SELECT name FROM components WHERE id=?")?;
    for (id, [old, new]) in amounts {
        if old != new {
            let name: String = query.query_row([id], |r| r.get(0))?;
            changes.push(json!(["part", old, new, name, id]));
        }
    }
    if !changes.is_empty() {
        db.execute_batch(INSTALL)?;
        db.execute(
            "INSERT INTO project_changes VALUES(?,?,?)",
            params![
                next.id,
                next.revision + 1,
                json!({"revision":next.revision+1,"at":next.updated_at,"changes":changes})
                    .to_string()
            ],
        )?;
    }
    Ok(())
}
const HISTORY: &str = "SELECT c.document,c.revision,e.revision
    FROM project_changes c LEFT JOIN entries e ON e.id=c.project_id AND e.kind='project'";

fn valid_change(value: &Value) -> bool {
    let Some(fields) = value.as_array() else {
        return false;
    };
    match fields.as_slice() {
        [key] => matches!(key.as_str(), Some("notes" | "files")),
        [key, a, b] if key == "inactive" => a.is_boolean() && b.is_boolean(),
        [key, a, b] => {
            matches!(key.as_str(), Some("name" | "status" | "date" | "group"))
                && a.is_string()
                && b.is_string()
        }
        [key, a, b, name, id] => {
            key == "part" && a.is_u64() && b.is_u64() && name.is_string() && id.is_i64()
        }
        _ => false,
    }
}

fn checked_row(row: &rusqlite::Row<'_>) -> Result<Value> {
    let value: Value = serde_json::from_str(&row.get::<_, String>(0)?)?;
    let revision: i64 = row.get(1)?;
    let current: i64 = row.get(2)?;
    if !(2..=current).contains(&revision)
        || value["revision"] != revision
        || !value["at"].is_i64()
        || !value["changes"]
            .as_array()
            .is_some_and(|items| !items.is_empty() && items.iter().all(valid_change))
    {
        return Err("Invalid project history".into());
    }
    Ok(value)
}

pub(super) fn verify(db: &Connection) -> Result<()> {
    if db.table_exists(None, "project_changes")? {
        let mut q = db.prepare(HISTORY)?;
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            checked_row(row)?;
        }
    }
    Ok(())
}

impl Library {
    pub fn project_history(&self, id: i64) -> Result<Vec<Value>> {
        if !self.db.table_exists(None, "project_changes")? {
            return Ok(vec![]);
        }
        let mut q = self.db.prepare(&format!(
            "{HISTORY} WHERE c.project_id=? ORDER BY c.revision DESC LIMIT 50"
        ))?;
        q.query_and_then([id], checked_row)?.collect()
    }
}

#[test]
fn history_follows_successful_edits_and_replication() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let mut p = lib.save_entry(serde_json::from_value(
        json!({"kind":"project","id":-1,"revision":0,"name":"Test","status":"idea"}),
    )?)?;
    assert!(lib.project_history(p.id)?.is_empty());
    p.status = "planned".into();
    let id = p.id;
    lib.save_entry(p.clone())?;
    assert!(lib.save_entry(p).is_err());
    let rows = lib.project_history(id)?;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["changes"], json!([["status", "idea", "planned"]]));
    let preview = lib.review_removal(crate::Target::Project, id, 2, None)?;
    assert_eq!(preview["before"]["history"], 1);
    assert_eq!(lib.project_history(id)?, rows);
    let replica = lib.replica()?;
    assert_eq!(lib.stage_replica(&replica)?.project_history(id)?, rows);
    Ok(())
}

#[test]
fn linked_group_rename_records_a_project_change() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let mut groups = lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"kind":"reference","name":"groups","fields":["Old"]}),
    )?)?;
    let p = lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"kind":"project","name":"Lab","group":"Old"}),
    )?)?;
    groups.field_renames.insert("Old".into(), "New".into());
    lib.save_entry(groups)?;
    let rows = lib.project_history(p.id)?;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["changes"], json!([["group", "Old", "New"]]));
    assert_eq!(rows[0]["revision"], p.revision + 1);
    Ok(())
}

#[test]
fn reject_malformed_history_on_read_restore_and_replication() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let mut project = lib.save_entry(serde_json::from_value(
        json!({"kind":"project","id":-1,"revision":0,"name":"Old"}),
    )?)?;
    project.name = "New".into();
    let id = lib.save_entry(project)?.id;
    for invalid in [
        json!({}),
        json!({"revision":2,"at":1,"changes":[["part",1]]}),
        json!({"revision":3,"at":1,"changes":[["notes"]]}),
        json!({"revision":2,"at":1,"changes":[["name",{},1]]}),
    ] {
        lib.db.execute(
            "UPDATE project_changes SET document=?",
            [invalid.to_string()],
        )?;
        assert!(lib.stage_replica(&lib.replica()?).is_err());
        assert!(lib.project_history(id).is_err());
        assert!(lib.archive(out.path()).is_err());
    }
    Ok(())
}
