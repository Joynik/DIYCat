//! Preview dependent revisions in the same transaction as the proposed catalog settings.
use super::{entry_by_id, only};
use crate::{Entry, Kind, Library, Result, ledger};
use rusqlite::Connection;
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn revisions(tx: &Connection, sql: &str) -> Result<BTreeMap<i64, i64>> {
    let mut q = tx.prepare(sql)?;
    Ok(q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?)
}

const CARDS: &str = "SELECT id, revision FROM components";
const RECORDS: &str = "SELECT id, revision FROM entries";
// Compare each order, including empty ones. Offset changes could hide in an aggregate balance.
const RECEIPTS:&str="SELECT id, (json_extract(document,'$.status')='received' OR
    json_extract(document,'$.status') IN (SELECT f.value FROM entries e,json_each(e.document,'$.receipts') f
    WHERE e.kind='reference' AND json_extract(e.document,'$.name')='purchases'))
    FROM entries WHERE kind='purchase'";

fn changed(
    tx: &Connection,
    sql: &str,
    before: &BTreeMap<i64, i64>,
    skip: Option<i64>,
) -> Result<Vec<i64>> {
    Ok(revisions(tx, sql)?
        .into_iter()
        .filter_map(|(id, revision)| {
            (Some(id) != skip && before.get(&id) != Some(&revision)).then_some(id)
        })
        .collect())
}

fn category(old: &Entry, input: &Value) -> Result<Entry> {
    only(
        input,
        &[
            "kind",
            "revision",
            "name",
            "slug",
            "inactive",
            "fields",
            "rules",
            "fieldRenames",
        ],
    )?;
    let mut doc = json!(old);
    let mut renamed = old.fields.clone();
    if let Some(raw) = input.get("fieldRenames") {
        let pairs: BTreeMap<String, String> = serde_json::from_value(raw.clone())?;
        for (from, to) in pairs {
            if old.fields.contains(&to) {
                return Err("Field already exists".into());
            }
            let pos = old
                .fields
                .iter()
                .position(|k| k == &from)
                .ok_or("Unknown local field")?;
            renamed[pos] = to.clone();
            if let Some(rule) = doc["rules"].as_object_mut().unwrap().remove(&from) {
                doc["rules"][&to] = rule;
            }
        }
        doc["fieldRenames"] = raw.clone();
    }
    doc["fields"] = json!(renamed);
    for key in ["name", "slug", "inactive", "fields"] {
        if let Some(v) = input.get(key) {
            doc[key] = v.clone();
        }
    }
    if let Some(rules) = input.get("rules") {
        for (name, patch) in rules.as_object().ok_or("Expected field rules")? {
            let rule = doc["rules"]
                .as_object_mut()
                .unwrap()
                .entry(name)
                .or_insert_with(|| json!({}));
            for (key, value) in patch.as_object().ok_or("Expected a rule object")? {
                rule[key] = value.clone();
            }
        }
    }
    let next: Entry = serde_json::from_value(doc)?;
    if renamed.iter().any(|key| !next.fields.contains(key)) {
        return Err("Keep all local fields. Use fieldRenames to rename.".into());
    }
    Ok(next)
}

fn reference(old: &Entry, input: &Value) -> Result<Entry> {
    let mut doc = json!(old);
    if let Some(map) = input.get("fieldRenames") {
        only(input, &["kind", "revision", "fieldRenames"])?;
        if map.as_object().is_none_or(|m| m.len() != 1) {
            return Err("Provide one linked rename".into());
        }
        doc["fieldRenames"] = map.clone();
    } else {
        let allowed = super::record_fields(Kind::Reference);
        for (k, v) in input.as_object().ok_or("Expected a reference patch")? {
            if k == "name" || (k != "revision" && !allowed.contains(&k.as_str())) {
                return Err(format!("Unknown or protected field: {k}").into());
            }
            doc[k] = v.clone();
        }
    }
    Ok(serde_json::from_value(doc)?)
}

impl Library {
    pub fn configure_record(
        &mut self,
        id: i64,
        input: Value,
        confirm: Option<&str>,
    ) -> Result<Value> {
        self.reviewed(("configure", id, &input), confirm, |tx, root, imports| {
            let old = entry_by_id(tx, id)?;
            if !matches!(old.kind, Kind::Category | Kind::Reference)
                || input["kind"] != json!(old.kind)
            {
                return Err("Expected a matching category or reference list".into());
            }
            if input["revision"].as_i64() != Some(old.revision) {
                return Err("Record changed. Read the current revision.".into());
            }
            let cards = revisions(tx, CARDS)?;
            let records = revisions(tx, RECORDS)?;
            let purchases = old.kind == Kind::Reference && old.name == "purchases";
            let flags = purchases.then(|| revisions(tx, RECEIPTS)).transpose()?;
            let saved = if old.kind == Kind::Category && input.get("siblings").is_some() {
                only(&input, &["kind", "revision", "parent", "siblings"])?;
                let parent = serde_json::from_value(
                    input.get("parent").ok_or("Supply parent or null")?.clone(),
                )?;
                let siblings: Vec<i64> = serde_json::from_value(input["siblings"].clone())?;
                Self::place_category(tx, ledger::categories(tx)?, id, parent, &siblings)?;
                entry_by_id(tx, id)?
            } else {
                let mut next = if old.kind == Kind::Category {
                    category(&old, &input)?
                } else {
                    reference(&old, &input)?
                };
                next.name = next.name.trim().into();
                if next.field_renames.is_empty() && json!(next) == json!(old) {
                    return Err("No configuration changes".into());
                }
                Self::write_entry(tx, root, next, imports)?
            };
            if let Some(before) = flags
                && before != revisions(tx, RECEIPTS)?
            {
                return Err(
                    "Receipt mismatch. A status edit would reclassify an existing order.".into(),
                );
            }
            let touched = changed(tx, RECORDS, &records, Some(id))?;
            if saved.revision == old.revision && touched.is_empty() {
                return Err("No configuration changes".into());
            }
            let impact = json!({"components":changed(tx,CARDS,&cards,None)?,"records":touched,
                "siblings":input["siblings"],"fieldRenames":input["fieldRenames"]});
            Ok(json!({"before":old,"after":saved,"impact":impact,"balances":[],"receipt":null}))
        })
    }
}
