//! Projects reserve nothing. Only received purchases and posted expenses affect stock.
use super::{Library, Result};
use rusqlite::{Connection, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Project,
    Purchase,
    Expense,
    Note,
    Category,
    Reference,
}

#[derive(Clone, Default, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Line {
    pub component: i64,
    pub quantity: i64,
    pub amount: i64,
    pub paid: Option<i64>,
    pub currency: String,
    pub rate: i64,
    pub seller: String,
    pub url: String,
    pub seller_url: String,
    pub line_id: String,
    pub delivery: String,
    pub tracking: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: i64,
    pub revision: i64,
    #[serde(default)]
    pub created_at: Option<i64>,
    #[serde(default)]
    pub updated_at: Option<i64>,
    #[serde(default)]
    pub slug: String,
    #[serde(default)]
    pub inactive: bool,
    #[serde(default)]
    pub note_order: i64,
    #[serde(default)]
    pub category_order: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category_key: Option<String>,
    pub kind: Kind,
    pub name: String,
    #[serde(default)]
    pub photos: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub crops: Vec<Option<crate::Crop>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub documents: Vec<crate::Document>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub receipts: Vec<String>,
    #[serde(default)]
    pub default_value: String,
    #[serde(default)]
    pub colors: BTreeMap<String, String>,
    #[serde(default)]
    pub labels: BTreeMap<String, String>,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub number: String,
    #[serde(default)]
    pub project: Option<i64>,
    #[serde(default)]
    pub parent: Option<i64>,
    #[serde(default)]
    pub lines: Vec<Line>,
    #[serde(default)]
    pub fields: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub organizers: Vec<organizers::Organizer>,
    #[serde(default, skip_serializing)]
    pub field_renames: BTreeMap<String, String>,
    #[serde(default)]
    pub rules: super::specs::Rules,
}

pub(super) fn install(db: &Connection) -> Result<()> {
    db.execute_batch("BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS entries(
      id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, kind TEXT NOT NULL,
      document TEXT NOT NULL CHECK(json_valid(document))) STRICT;
    CREATE TABLE IF NOT EXISTS positions(
      entry_id INTEGER NOT NULL REFERENCES entries(id), component_id INTEGER NOT NULL REFERENCES components(id),
      quantity INTEGER NOT NULL CHECK(quantity>0), movement INTEGER NOT NULL CHECK(movement BETWEEN -1 AND 1),
      PRIMARY KEY(entry_id,component_id)) STRICT;
    CREATE INDEX IF NOT EXISTS by_component ON positions(component_id);
    CREATE VIEW IF NOT EXISTS stock AS SELECT component_id, SUM(quantity*movement) AS balance
       FROM positions GROUP BY component_id;
    PRAGMA user_version=2; COMMIT;")?;
    Ok(())
}

pub(super) fn balances(db: &Connection) -> Result<BTreeMap<i64, i64>> {
    let mut query = db.prepare("SELECT component_id,balance FROM stock")?;
    Ok(query
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?)
}

impl Entry {
    // Older cards and CLI clients use the category name as their lookup key.
    pub fn category_key(&self) -> &String {
        self.category_key.as_ref().unwrap_or(&self.name)
    }
}

fn check_siblings(rows: &BTreeMap<i64, Entry>, entry: &Entry) -> Result<()> {
    let name = entry.name.to_lowercase();
    if rows.values().any(|other| {
        other.id != entry.id && other.parent == entry.parent && other.name.to_lowercase() == name
    }) {
        return Err("Category already exists".into());
    }
    Ok(())
}

pub(super) fn categories(db: &Connection) -> Result<BTreeMap<i64, Entry>> {
    let mut q = db.prepare("SELECT document FROM entries WHERE kind='category'")?;
    let mut rows = BTreeMap::new();
    for row in q.query_map([], |r| r.get::<_, String>(0))? {
        let entry: Entry = serde_json::from_str(&row?)?;
        rows.insert(entry.id, entry);
    }
    Ok(rows)
}
pub(super) fn lineage<'a>(
    rows: &'a BTreeMap<i64, Entry>,
    row: &'a Entry,
) -> Result<Vec<&'a Entry>> {
    let mut path = vec![row];
    let mut seen = BTreeSet::from([row.id]);
    let mut next = row.parent;
    while let Some(id) = next {
        if !seen.insert(id) {
            return Err("Category cycle".into());
        }
        let parent = rows.get(&id).ok_or("Parent category not found")?;
        path.push(parent);
        next = parent.parent;
    }
    path.reverse();
    Ok(path)
}
fn inherited(rows: &BTreeMap<i64, Entry>, row: &Entry) -> Result<Vec<String>> {
    let mut keys = BTreeSet::new();
    Ok(lineage(rows, row)?
        .into_iter()
        .flat_map(|e| e.fields.iter())
        .filter(|k| keys.insert(*k))
        .cloned()
        .collect())
}

pub(super) fn component_default(db: &Connection) -> Result<String> {
    Ok(db.query_row("SELECT coalesce((SELECT coalesce(nullif(json_extract(document,'$.defaultValue'),''),json_extract(document,'$.fields[0]')) FROM entries WHERE kind='reference' AND json_extract(document,'$.name')='components'),'Standard')",[],|r|r.get(0))?)
}
pub(super) fn movement(tx: &Connection, entry: &Entry) -> Result<i64> {
    use Kind::*;
    Ok(match entry.kind {
            Purchase if entry.status == "received" || tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM entries e,json_each(e.document,'$.receipts') r WHERE e.kind='reference' AND json_extract(e.document,'$.name')='purchases' AND r.value=?)",
                [&entry.status],|row|row.get::<_,bool>(0))? => 1,
            Purchase if matches!(entry.status.as_str(),"ordered"|"in_transit")=>0,
            Purchase if tx.query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM entries e, json_each(e.document,'$.fields') f
                    WHERE e.kind='reference' AND json_extract(e.document,'$.name')='purchases' AND f.value=?1
                    UNION ALL
                    SELECT 1 FROM entries WHERE kind='purchase' AND id=?2 AND json_extract(document,'$.status')=?1
                )",params![entry.status,entry.id],|r| r.get::<_,bool>(0))? => 0,
            Purchase => return Err("Invalid purchase status".into()),
            Expense => -1,
            _ => 0,
        })
}
fn prepare_category(tx: &Connection, entry: &mut Entry) -> Result<()> {
    use Kind::*;
    if entry.kind == Category {
        let rows = categories(tx)?;
        entry.category_order = rows
            .get(&entry.id)
            .filter(|old| old.parent == entry.parent)
            .map_or(
                if entry.revision == 0 {
                    entry.category_order
                } else {
                    0
                },
                |old| old.category_order,
            );
        check_siblings(&rows, entry)?;
        // Derive the key on the server. Never let a supplied key relink another branch.
        entry.category_key =
            if let Some(old) = rows.get(&entry.id).filter(|old| old.name == entry.name) {
                old.category_key.clone()
            } else {
                let occupied = |key: &str| {
                    rows.values().any(|other| {
                        other.id != entry.id
                            && other.category_key().to_lowercase() == key.to_lowercase()
                    })
                };
                if occupied(&entry.name) {
                    let mut key = format!("{} [#{}]", entry.name, entry.id);
                    while occupied(&key)
                        || tx.query_row(
                            "SELECT EXISTS(SELECT 1 FROM components WHERE category=?)",
                            [&key],
                            |r| r.get::<_, bool>(0),
                        )?
                    {
                        key.push('#');
                    }
                    Some(key)
                } else {
                    None
                }
            };
        super::specs::validate_entry(entry)?;
        lineage(&rows, entry)?;
        if !entry.field_renames.is_empty() {
            super::specs::rename_fields(tx, &rows, entry)?;
            entry.field_renames.clear();
        }
        if let Some(old) = rows
            .get(&entry.id)
            .filter(|old| old.category_key() != entry.category_key())
        {
            if tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM components WHERE category=?)",
                [entry.category_key()],
                |r| r.get::<_, bool>(0),
            )? {
                return Err("Another category already uses this name.".into());
            }
            tx.execute("UPDATE components SET category=?1, revision=revision+1,
                    document=json_set(document,'$.updatedAt',unixepoch(),'$.category',?1,'$.revision',revision+1) WHERE category=?2",params![entry.category_key(),old.category_key()])?;
            tx.execute("INSERT INTO changes(component_id,revision,document) SELECT id,revision,document FROM components WHERE category=?",[entry.category_key()])?;
        }
    }
    Ok(())
}
mod linked;
mod organizers;
fn validate_reference(tx: &Connection, entry: &Entry) -> Result<()> {
    use Kind::*;
    if entry.kind == Reference {
        let mut seen = BTreeSet::new();
        if !matches!(
            entry.name.as_str(),
            "makers"
                | "ports"
                | "locations"
                | "organizers"
                | "stores"
                | "carriers"
                | "groups"
                | "units"
                | "signs"
                | "separators"
                | "purchases"
                | "projects"
                | "components"
        ) {
            return Err("Unknown reference list".into());
        }
        if matches!(entry.name.as_str(), "purchases" | "projects" | "components")
            && entry.fields.is_empty()
        {
            return Err("Add a status".into());
        }
        if entry.name == "purchases"
            && entry.fields.iter().any(|v| {
                matches!(
                    v.to_lowercase().as_str(),
                    "received" | "получено" | "отримано"
                )
            })
        {
            return Err("Received is a reserved status".into());
        }
        if entry.fields.iter().any(|v| {
            v.is_empty()
                || v.trim() != v
                || v.chars().count() > 120
                || !seen.insert(v.to_lowercase())
        }) {
            return Err("Use unique names up to 120 characters".into());
        }
        if !entry.default_value.is_empty() && !entry.fields.contains(&entry.default_value) {
            return Err("Select a default from the current list".into());
        }
        if entry
            .receipts
            .iter()
            .any(|key| entry.name != "purchases" || !entry.fields.contains(key))
            || entry.colors.values().any(|v| {
                v.len() != 7
                    || !v.starts_with('#')
                    || !v[1..].bytes().all(|b| b.is_ascii_hexdigit())
            })
            || entry
                .labels
                .values()
                .any(|v| v.trim().is_empty() || v.chars().count() > 120)
        {
            return Err("Invalid status settings".into());
        }
        let owner: Option<i64> = tx.query_row(
                "SELECT max(id) FROM entries WHERE kind='reference' AND json_extract(document,'$.name')=?",
                [&entry.name], |row|row.get(0))?;
        if owner != (entry.revision > 0).then_some(entry.id) {
            return Err("Reference list changed. Reopen the library.".into());
        }
    }

    Ok(())
}
// Stock aggregates purchase offers but project and expense lines must be unique.
pub(super) fn quantities(entry: &Entry) -> Result<BTreeMap<i64, i64>> {
    use Kind::Purchase;
    let mut amounts = BTreeMap::new();
    let mut total = 0_i128;
    for line in &entry.lines {
        if entry.kind != Purchase && amounts.contains_key(&line.component) {
            return Err("Duplicate component".into());
        }
        if line.quantity < 1
            || line.quantity > 1_000_000_000
            || line.amount < 0
            || line.paid.is_some_and(|amount| amount < 0)
            || line.rate < 0
        {
            return Err("Invalid quantity or price".into());
        }
        if entry.kind == Purchase
            && (!matches!(line.currency.as_str(), "UAH" | "USD" | "EUR" | "CNY")
                || (line.rate == 0 && line.paid.is_none()))
        {
            return Err("Invalid currency or rate".into());
        }
        if entry.kind == Purchase {
            super::validate_url(&line.url)?;
            super::validate_url(&line.seller_url)?;
            if [line.amount, line.rate, line.paid.unwrap_or_default()]
                .into_iter()
                .any(|n| n > super::MAX_SAFE)
            {
                return Err("Invalid quantity or price".into());
            }
            let quantity = i128::from(line.quantity);
            let cost = if let Some(paid) = line.paid {
                quantity * i128::from(paid)
            } else {
                let product = (quantity * i128::from(line.amount))
                    .checked_mul(i128::from(line.rate))
                    .ok_or("Price overflow")?;
                product.checked_add(5000).ok_or("Price overflow")? / 10000
            };
            total += cost;
            if total > i128::from(super::MAX_SAFE) {
                return Err("Price overflow".into());
            }
        }
        let amount = amounts.entry(line.component).or_insert(0_i64);
        *amount = amount
            .checked_add(line.quantity)
            .ok_or("Invalid quantity")?;
    }
    Ok(amounts)
}
fn replace_positions(tx: &Connection, entry: &Entry, movement: i64) -> Result<()> {
    use Kind::*;
    tx.execute("DELETE FROM positions WHERE entry_id=?", [entry.id])?;
    if entry.kind == Reference && entry.name == "purchases" {
        tx.execute("UPDATE positions SET movement=CASE WHEN entry_id IN
            (SELECT id FROM entries WHERE kind='purchase' AND (json_extract(document,'$.status')='received'
             OR json_extract(document,'$.status') IN (SELECT value FROM json_each(?1))))
             THEN 1 ELSE 0 END WHERE entry_id IN (SELECT id FROM entries WHERE kind='purchase')",
             [serde_json::to_string(&entry.receipts)?])?;
    }
    for (id, quantity) in quantities(entry)? {
        tx.execute(
            "INSERT INTO positions VALUES(?,?,?,?)",
            params![entry.id, id, quantity, movement],
        )?;
    }
    if tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM stock WHERE balance<0 OR balance>9007199254740991)",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Err("Insufficient stock".into());
    }

    Ok(())
}
fn validate_header(tx: &Connection, entry: &mut Entry) -> Result<()> {
    use Kind::*;
    entry.name = entry.name.trim().into();
    if entry.name.is_empty() {
        return Err("Name required".into());
    }
    if entry.kind != Category && entry.parent.is_some() {
        return Err("Unexpected parent category".into());
    }

    if !entry.date.is_empty()
        && !tx.query_row(
            "SELECT length(?1)=10 AND date(?1,'+0 days') IS ?1",
            [&entry.date],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err("Invalid date".into());
    }
    if entry.kind == Expense && entry.lines.is_empty() {
        return Err("Add a component".into());
    }
    if matches!(entry.kind, Category | Note | Reference) && !entry.lines.is_empty() {
        return Err("Unexpected positions".into());
    }

    if entry.kind == Expense
        && !tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM entries WHERE id=? AND kind='project')",
            [entry.project],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err("Choose a project".into());
    }
    Ok(())
}
impl Library {
    pub fn category_fields(&self) -> Result<BTreeMap<String, Vec<String>>> {
        let rows = categories(&self.db)?;
        rows.values()
            .map(|row| Ok((row.category_key().clone(), inherited(&rows, row)?)))
            .collect()
    }
    pub fn default_component_status(&self) -> Result<String> {
        component_default(&self.db)
    }
    pub fn entries(&self) -> Result<Vec<Entry>> {
        let mut q = self
            .db
            .prepare("SELECT document FROM entries ORDER BY
            CASE WHEN kind='note' THEN coalesce(json_extract(document,'$.noteOrder'),0) ELSE 0 END, id DESC")?;
        q.query_map([], |r| r.get::<_, String>(0))?
            .map(|json| {
                let entry: Entry = serde_json::from_str(&json?)?;
                entry.check_organizers()?;
                Ok(entry)
            })
            .collect()
    }
    /// Only the source changes parent. The destination must include every sibling exactly once.
    pub fn move_category(
        &mut self,
        source: i64,
        parent: Option<i64>,
        siblings: &[i64],
        revisions: &[(i64, i64)],
    ) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let rows = categories(&tx)?;
        let stale = "Category tree changed. Review the current tree and try again.";
        if rows.len() != revisions.len()
            || rows
                .iter()
                .map(|(&id, row)| (id, row.revision))
                .collect::<BTreeMap<_, _>>()
                != revisions.iter().copied().collect()
        {
            return Err(stale.into());
        }
        Self::place_category(&tx, rows, source, parent, siblings)?;
        tx.commit()?;
        Ok(())
    }

    pub(crate) fn place_category(
        tx: &Connection,
        mut rows: BTreeMap<i64, Entry>,
        source: i64,
        parent: Option<i64>,
        siblings: &[i64],
    ) -> Result<()> {
        let stale = "Category tree changed. Review the current tree and try again.";
        let moved = rows.get_mut(&source).ok_or(stale)?;
        let reparent = moved.parent != parent;
        moved.parent = parent;
        check_siblings(&rows, &rows[&source])?;
        lineage(&rows, &rows[&source])?;
        let expected = rows
            .values()
            .filter(|e| e.parent == parent)
            .map(|e| e.id)
            .collect::<BTreeSet<_>>();
        if siblings.len() != expected.len() || expected != siblings.iter().copied().collect() {
            return Err(stale.into());
        }
        let previous = reparent.then(|| super::specs::schema(tx)).transpose()?;
        for (rank, id) in (1_i64..).zip(siblings) {
            let row = &rows[id];
            if row.category_order != rank || (reparent && *id == source) {
                tx.execute("UPDATE entries SET revision=revision+1,
                 document=json_set(document,'$.parent',?1,'$.categoryOrder',?2,'$.revision',revision+1)
                 WHERE id=?3",params![parent,rank,id])?;
            }
        }
        if let Some(previous) = previous {
            super::specs::check_existing(tx, &previous)?;
        }

        Ok(())
    }
    /// Each pair is a note ID and the revision reviewed by the user, in the requested order.
    pub fn reorder_notes(&mut self, notes: &[(i64, i64)]) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::place_notes(&tx, notes)?;
        tx.commit()?;
        Ok(())
    }

    pub fn review_note_order(
        &mut self,
        notes: &[(i64, i64)],
        confirm: Option<&str>,
    ) -> Result<serde_json::Value> {
        self.reviewed(("order-notes",notes),confirm,|tx,_,_|{
            let read=||->Result<_>{
                let mut q=tx.prepare("SELECT id,revision,coalesce(json_extract(document,'$.noteOrder'),0) FROM entries WHERE kind='note' ORDER BY 3,id DESC")?;
                Ok(q.query_map([],|r|Ok(serde_json::json!({"id":r.get::<_,i64>(0)?,"revision":r.get::<_,i64>(1)?,"noteOrder":r.get::<_,i64>(2)?})))?.collect::<rusqlite::Result<Vec<_>>>()?)
            };
            let before=read()?;
            Self::place_notes(tx,notes)?;
            let after=read()?;
            if before==after {return Err("No order changes".into())}
            Ok(serde_json::json!({"operation":"order-notes","before":before,"after":after}))
        })
    }

    fn place_notes(tx: &Connection, notes: &[(i64, i64)]) -> Result<()> {
        let current = tx
            .prepare("SELECT id,revision FROM entries WHERE kind='note'")?
            .query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))?
            .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
        if current.len() != notes.len() || current != notes.iter().copied().collect() {
            return Err("Notes changed. Refresh the library and try again.".into());
        }
        {
            let mut update = tx.prepare(
                "UPDATE entries SET revision=revision+1,
                document=json_set(document,'$.noteOrder',?1,'$.revision',revision+1)
                WHERE id=?2 AND coalesce(json_extract(document,'$.noteOrder'),0)<>?1",
            )?;
            for (index, (id, _)) in (1_i64..).zip(notes) {
                update.execute(params![index, id])?;
            }
        }
        Ok(())
    }
    pub fn save_notes(&mut self, notes: Vec<Entry>) -> Result<Vec<Entry>> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut imports = super::photos::Imports::default();
        let mut saved = Vec::new();
        let mut seen = BTreeSet::new();
        for note in notes {
            if note.kind != Kind::Note || (note.id != -1 && !seen.insert(note.id)) {
                return Err("Invalid or duplicate note".into());
            }
            saved.push(Self::write_entry(&tx, &self.root, note, &mut imports)?);
        }
        tx.commit()?;
        Ok(saved)
    }
    pub fn save_entry(&mut self, entry: Entry) -> Result<Entry> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let mut imports = super::photos::Imports::new(false, self.staged_files.is_some());
        let saved = Self::write_entry(&tx, &self.root, entry, &mut imports)?;
        tx.commit()?;
        self.finish_import(imports);
        Ok(saved)
    }
    pub(super) fn write_entry(
        tx: &Connection,
        root: &std::path::Path,
        mut entry: Entry,
        imports: &mut crate::photos::Imports,
    ) -> Result<Entry> {
        use Kind::*;
        validate_header(tx, &mut entry)?;
        let movement = movement(tx, &entry)?;
        let kind = serde_json::to_value(entry.kind)?
            .as_str()
            .ok_or("Invalid kind")?
            .to_owned();
        super::validate_slug(tx, &entry.slug, entry.id, &kind)?;
        if entry.id == -1 && entry.revision == 0 {
            entry.id = crate::removal::next_entry(tx)?;
        } else if !tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM entries WHERE id=? AND revision=? AND kind=?)",
            params![entry.id, entry.revision, kind],
            |r| r.get::<_, bool>(0),
        )? {
            return Err("Record changed. Reopen the library.".into());
        }
        entry.note_order = if entry.kind == Note && entry.revision > 0 {
            tx.query_row(
                "SELECT coalesce(json_extract(document,'$.noteOrder'),0) FROM entries WHERE id=?",
                [entry.id],
                |row| row.get(0),
            )?
        } else {
            0
        };
        prepare_category(tx, &mut entry)?;
        if entry.kind == Reference && !entry.field_renames.is_empty() {
            entry = linked::rename(tx, entry)?;
        }
        entry.check_organizers()?;
        validate_reference(tx, &entry)?;
        if entry.kind == Project {
            super::photos::prepare(
                &root.join("images"),
                &mut entry.photos,
                &mut entry.crops,
                imports,
            )?;
            super::assets::prepare(root, &mut entry.documents, imports)?;
        } else if !entry.documents.is_empty() || !entry.crops.is_empty() {
            return Err("Invalid document".into());
        } else if !entry.photos.is_empty() {
            return Err("Only projects accept images".into());
        }
        let previous = (entry.kind == Category)
            .then(|| super::specs::schema(tx))
            .transpose()?;
        (entry.created_at, entry.updated_at) =
            super::timestamps(tx, false, entry.id, entry.revision)?;
        if entry.kind == Project && entry.revision > 0 {
            super::project_history::record(tx, &entry)?;
        }
        entry.revision += 1;
        tx.execute("INSERT INTO entries VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,document=excluded.document",params![entry.id,entry.revision,kind,serde_json::to_string(&entry)?])?;
        if let Some(previous) = previous {
            super::specs::check_existing(tx, &previous)?;
        }
        replace_positions(tx, &entry, movement)?;
        Ok(entry)
    }
}

#[cfg(test)]
mod tests;
