//! Apply one explicit linked rename in the reference editor's write transaction.
use super::{Connection, Entry, Kind, Result, params};
use crate::{Part, specs};
const CONFLICT: &str = "Conflicting reference rename";

pub(super) fn rename(tx: &Connection, request: Entry) -> Result<Entry> {
    if request.field_renames.len() != 1 {
        return Err(CONFLICT.into());
    }
    let (from, to) = request.field_renames.into_iter().next().ok_or(CONFLICT)?;
    let raw: String = tx.query_row(
        "SELECT document FROM entries WHERE id=? AND kind='reference' AND revision=?",
        params![request.id, request.revision],
        |r| r.get(0),
    )?;
    let mut reference: Entry = serde_json::from_str(&raw)?;
    if from == to
        || reference.name != request.name
        || !reference.fields.contains(&from)
        || reference.labels.contains_key(&to)
        || reference.colors.contains_key(&to)
    {
        return Err(CONFLICT.into());
    }
    if reference.name == "projects" && matches!(from.as_str(), "planned" | "in_progress") {
        return Err("Change the display label for overview statuses".into());
    }
    let target = to.to_lowercase();
    let replace = |value: &mut String| -> Result<bool> {
        if value == &from {
            value.clone_from(&to);
            return Ok(true);
        }
        if value.to_lowercase() == target {
            return Err(CONFLICT.into());
        }
        Ok(false)
    };
    for value in reference
        .fields
        .iter_mut()
        .chain(&mut reference.receipts)
        .chain(std::iter::once(&mut reference.default_value))
    {
        replace(value)?;
    }
    for map in [&mut reference.labels, &mut reference.colors] {
        if let Some(value) = map.remove(&from) {
            map.insert(to.clone(), value);
        }
    }
    super::validate_reference(tx, &reference)?;
    let name = reference.name.as_str();
    if name == "components" {
        let mut q = tx.prepare("SELECT document FROM components ORDER BY id")?;
        for raw in q.query_map([], |r| r.get::<_, String>(0))? {
            let mut p: Part = serde_json::from_str(&raw?)?;
            if replace(&mut p.status)? {
                specs::record_change(tx, &mut p)?;
            }
        }
    } else {
        let kind = match name {
            "projects" | "groups" => "project",
            "purchases" | "carriers" | "stores" => "purchase",
            _ => return Err(CONFLICT.into()),
        };
        let mut q = tx.prepare("SELECT document FROM entries WHERE kind=? ORDER BY id")?;
        for raw in q.query_map([kind], |r| r.get::<_, String>(0))? {
            let mut e: Entry = serde_json::from_str(&raw?)?;
            let mut changed = match name {
                "projects" | "purchases" => replace(&mut e.status)?,
                "groups" | "stores" => replace(&mut e.group)?,
                _ => false,
            };
            if e.kind == Kind::Purchase && name == "carriers" {
                for line in &mut e.lines {
                    changed |= replace(&mut line.delivery)?;
                }
            }
            if changed {
                e.updated_at = Some(tx.query_row("SELECT unixepoch()", [], |r| r.get(0))?);
                if e.kind == Kind::Project {
                    crate::project_history::record(tx, &e)?;
                }
                e.revision += 1;
                tx.execute(
                    "UPDATE entries SET revision=?,document=? WHERE id=?",
                    params![e.revision, serde_json::to_string(&e)?, e.id],
                )?;
            }
        }
    }
    Ok(reference)
}
