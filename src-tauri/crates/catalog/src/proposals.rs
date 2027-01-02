//! Reviewed record and gallery writes. Bind each confirmation to the library and exact request.
use crate::{Entry, Kind, Library, Result, exchange, ledger, photos};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::path::Path;

mod configure;

fn only(value: &Value, keys: &[&str]) -> Result<()> {
    for key in value.as_object().ok_or("Expected a JSON object")?.keys() {
        if !keys.contains(&key.as_str()) {
            return Err(format!("Unknown or protected field: {key}").into());
        }
    }
    Ok(())
}

pub(super) fn entry_by_id(tx: &Connection, id: i64) -> Result<Entry> {
    let doc: String = tx
        .query_row("SELECT document FROM entries WHERE id=?", [id], |row| {
            row.get(0)
        })
        .optional()?
        .ok_or("Unknown record")?;
    let entry: Entry = serde_json::from_str(&doc)?;
    if entry.id != id || id < 1 {
        return Err("Invalid record ID".into());
    }
    Ok(entry)
}

fn record_fields(kind: Kind) -> &'static [&'static str] {
    use Kind::*;
    match kind {
        Category => &[
            "name",
            "kind",
            "parent",
            "fields",
            "rules",
            "inactive",
            "slug",
            "categoryOrder",
        ],
        Project => &[
            "name", "kind", "group", "notes", "status", "inactive", "lines", "slug",
        ],
        Purchase => &[
            "name",
            "kind",
            "date",
            "notes",
            "group",
            "number",
            "status",
            "lines",
            "expectReceipt",
        ],
        Expense => &["name", "kind", "date", "notes", "project", "lines"],
        Note => &["name", "kind", "notes", "date"],
        Reference => &[
            "name",
            "kind",
            "fields",
            "labels",
            "receipts",
            "colors",
            "defaultValue",
            "organizers",
        ],
    }
}

fn validate_lines(input: &Value, kind: Kind) -> Result<()> {
    if let Some(lines) = input["lines"].as_array() {
        for line in lines {
            if kind == Kind::Purchase {
                only(
                    line,
                    &[
                        "component",
                        "quantity",
                        "amount",
                        "currency",
                        "paid",
                        "rate",
                        "seller",
                        "url",
                        "sellerUrl",
                        "lineId",
                        "delivery",
                        "tracking",
                    ],
                )?;
                if line.get("amount").is_none() {
                    return Err("Supply the unit amount in minor currency units".into());
                }
            } else {
                only(line, &["component", "quantity"])?;
            }
        }
    }
    Ok(())
}

fn draft(input: &Value, previous: Option<&Entry>) -> Result<(Entry, Option<bool>)> {
    use Kind::*;
    let kind: Kind = serde_json::from_value(input["kind"].clone())?;
    if let Some(old) = previous {
        if !matches!(kind, Purchase | Project | Note | Expense) || old.kind != kind {
            return Err("Choose a matching purchase, project, note or expense".into());
        }
        if input["revision"].as_i64() != Some(old.revision) {
            return Err("Revision conflict. Read the current record.".into());
        }
    }
    let receipt = if kind == Purchase {
        Some(
            input["expectReceipt"]
                .as_bool()
                .ok_or("Supply expectReceipt as true or false")?,
        )
    } else {
        None
    };
    validate_lines(input, kind)?;
    let mut merged = match previous {
        Some(old) => serde_json::to_value(old)?,
        None => json!({"id":-1,"revision":0}),
    };
    let allowed = record_fields(kind);
    for (key, value) in input.as_object().ok_or("Expected a JSON object")? {
        if previous.is_some() && key == "revision" {
            continue;
        }
        if !allowed.contains(&key.as_str()) {
            return Err(format!("Unknown or protected field: {key}").into());
        }
        if key != "expectReceipt" {
            merged[key] = value.clone();
        }
    }
    let mut entry: Entry = serde_json::from_value(merged)?;
    if entry.category_order < 0 || entry.category_order > i64::from(i32::MAX) {
        return Err("Invalid category order".into());
    }
    entry.name = entry.name.trim().into();
    if let Some(old) = previous
        && serde_json::to_value(old)? == serde_json::to_value(&entry)?
    {
        return Err("No record changes".into());
    }
    if matches!(kind, Purchase | Expense) && entry.date.is_empty() {
        return Err("Invalid date".into());
    }
    Ok((entry, receipt))
}

impl Library {
    pub fn record(&self, id: i64) -> Result<Entry> {
        let entry = entry_by_id(&self.db, id)?;
        entry.check_organizers()?;
        Ok(entry)
    }

    // Run ledger validation against a private copy of a read-only database.
    pub(super) fn simulate<T>(&self, action: impl FnOnce(&mut Self) -> Result<T>) -> Result<T> {
        let dir = tempfile::tempdir()?;
        let file = dir.path().join(crate::DB);
        self.db
            .execute("VACUUM INTO ?", [file.to_str().ok_or("Invalid path")?])?;
        let db = rusqlite::Connection::open(file)?;
        db.pragma_update(None, "trusted_schema", false)?;
        db.pragma_update(None, "foreign_keys", true)?;
        action(&mut Library {
            db,
            root: dir.path().to_owned(),
            staged_files: None,
        })
    }

    pub(super) fn reviewed(
        &mut self,
        request: impl serde::Serialize,
        confirm: Option<&str>,
        write: impl FnOnce(&Connection, &Path, &mut photos::Imports) -> Result<Value>,
    ) -> Result<Value> {
        let root = self.root.canonicalize()?;
        let bytes = serde_json::to_vec(&(&root, self.uuid()?, request))?;
        let run = |lib: &mut Self| -> Result<Value> {
            let tx = lib
                .db
                .transaction_with_behavior(TransactionBehavior::Immediate)?;
            let token = exchange::preview_token(&tx, &bytes)?;
            if confirm.is_some_and(|v| v != token) {
                return Err("Preview expired. Review again.".into());
            }
            // Existing media stay at the source. A preview verifies links but creates no files.
            let mut imports = photos::Imports::new(confirm.is_none(), lib.staged_files.is_some());
            let mut result = write(&tx, &root, &mut imports)?;
            result["dryRun"] = json!(confirm.is_none());
            result["token"] = json!(token);
            if confirm.is_some() {
                tx.commit()?;
                lib.finish_import(imports);
            } else {
                tx.rollback()?;
            }
            Ok(result)
        };
        if confirm.is_none() && self.db.is_readonly("main")? {
            self.simulate(run)
        } else {
            run(self)
        }
    }

    pub fn propose_record(&mut self, input: Value, confirm: Option<&str>) -> Result<Value> {
        self.review_record(None, input, confirm)
    }

    pub fn propose_record_update(
        &mut self,
        id: i64,
        input: Value,
        confirm: Option<&str>,
    ) -> Result<Value> {
        self.review_record(Some(id), input, confirm)
    }

    fn review_record(
        &mut self,
        id: Option<i64>,
        input: Value,
        confirm: Option<&str>,
    ) -> Result<Value> {
        self.reviewed(("record", id, &input), confirm, |tx, root, imports| {
            let previous = id.map(|key| entry_by_id(tx, key)).transpose()?;
            let (entry, receipt) = draft(&input, previous.as_ref())?;
            if let Some(expected) = receipt
                && (ledger::movement(tx, &entry)? == 1) != expected
            {
                return Err(
                    "Receipt mismatch. Check the purchase status before proceeding.".into(),
                );
            }
            // Only a new reference list can be created here. An existing list must be
            // edited in the app. Do not reinterpret a pending order as a receipt.
            if entry.kind == Kind::Reference
                && entry.name == "purchases"
                && tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM entries WHERE kind='purchase'
             AND json_extract(document,'$.status') IN (SELECT value FROM json_each(?1)))",
                    [serde_json::to_string(&entry.receipts)?],
                    |row| row.get::<_, bool>(0),
                )?
            {
                return Err(
                    "Receipt mismatch. A new status list would reclassify existing orders.".into(),
                );
            }
            let affected: BTreeSet<_> = entry
                .lines
                .iter()
                .chain(previous.iter().flat_map(|e| &e.lines))
                .map(|line| line.component)
                .collect();
            let snapshot = || {
                if affected.is_empty() {
                    Ok(Default::default())
                } else {
                    ledger::balances(tx)
                }
            };
            let before = snapshot()?;
            let saved = Self::write_entry(tx, root, entry, imports)?;
            let after = snapshot()?;
            let balances: Vec<_> = affected
                .into_iter()
                .map(|id| {
                    json!({
                        "component":id,"before":before.get(&id).copied().unwrap_or_default(),
                        "after":after.get(&id).copied().unwrap_or_default()
                    })
                })
                .collect();
            Ok(json!({"before":previous,"after":saved,"balances":balances,"receipt":receipt}))
        })
    }
}
