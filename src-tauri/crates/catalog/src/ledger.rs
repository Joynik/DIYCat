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
            .map(|json| Ok(serde_json::from_str(&json?)?))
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
        let mut rows = categories(&tx)?;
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
        let previous = reparent.then(|| super::specs::schema(&tx)).transpose()?;
        for (rank, id) in (1_i64..).zip(siblings) {
            let row = &rows[id];
            if row.category_order != rank || (reparent && *id == source) {
                tx.execute("UPDATE entries SET revision=revision+1,
                 document=json_set(document,'$.parent',?1,'$.categoryOrder',?2,'$.revision',revision+1)
                 WHERE id=?3",params![parent,rank,id])?;
            }
        }
        if let Some(previous) = previous {
            super::specs::check_existing(&tx, &previous)?;
        }
        tx.commit()?;
        Ok(())
    }
    /// Each pair is a note ID and the revision reviewed by the user, in the requested order.
    pub fn reorder_notes(&mut self, notes: &[(i64, i64)]) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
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
        tx.commit()?;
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
        let mut imports = super::photos::Imports::default();
        let saved = Self::write_entry(&tx, &self.root, entry, &mut imports)?;
        tx.commit()?;
        imports.commit();
        Ok(saved)
    }
    pub(super) fn write_entry(
        tx: &Connection,
        root: &std::path::Path,
        mut entry: Entry,
        imports: &mut crate::photos::Imports,
    ) -> Result<Entry> {
        use Kind::*;
        entry.name = entry.name.trim().into();
        if entry.name.is_empty() {
            return Err("Name required".into());
        }
        if entry.kind != Category && entry.parent.is_some() {
            return Err("Unexpected parent category".into());
        }
        let movement = match entry.kind {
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
        };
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
        if entry.kind == Category {
            let rows = categories(tx)?;
            entry.category_order = rows
                .get(&entry.id)
                .filter(|old| old.parent == entry.parent)
                .map_or(0, |old| old.category_order);
            check_siblings(&rows, &entry)?;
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
            super::specs::validate_entry(&entry)?;
            lineage(&rows, &entry)?;
            if !entry.field_renames.is_empty() {
                super::specs::rename_fields(tx, &rows, &entry)?;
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
        if entry.kind == Reference {
            let mut seen = BTreeSet::new();
            if !matches!(
                entry.name.as_str(),
                "makers"
                    | "ports"
                    | "locations"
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

        if entry.kind == Project {
            super::photos::prepare(&root.join("images"), &mut entry.photos, imports)?;
        } else if !entry.photos.is_empty() {
            return Err("Only projects accept images".into());
        }
        let previous = (entry.kind == Category)
            .then(|| super::specs::schema(tx))
            .transpose()?;
        (entry.created_at, entry.updated_at) =
            super::timestamps(tx, false, entry.id, entry.revision)?;
        entry.revision += 1;
        tx.execute("INSERT INTO entries VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,document=excluded.document",params![entry.id,entry.revision,kind,serde_json::to_string(&entry)?])?;
        if let Some(previous) = previous {
            super::specs::check_existing(tx, &previous)?;
        }
        tx.execute("DELETE FROM positions WHERE entry_id=?", [entry.id])?;
        if entry.kind == Reference && entry.name == "purchases" {
            tx.execute("UPDATE positions SET movement=CASE WHEN entry_id IN
            (SELECT id FROM entries WHERE kind='purchase' AND (json_extract(document,'$.status')='received'
             OR json_extract(document,'$.status') IN (SELECT value FROM json_each(?1))))
             THEN 1 ELSE 0 END WHERE entry_id IN (SELECT id FROM entries WHERE kind='purchase')",
             [serde_json::to_string(&entry.receipts)?])?;
        }
        let mut seen = BTreeSet::new();
        for line in &entry.lines {
            if entry.kind != Purchase && !seen.insert(line.component) {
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
            tx.execute(
                // The document retains individual sellers and prices. Stock uses one row per component.
                "INSERT INTO positions VALUES(?,?,?,?) ON CONFLICT(entry_id,component_id)
                 DO UPDATE SET quantity=positions.quantity+excluded.quantity",
                params![entry.id, line.component, line.quantity, movement],
            )?;
        }
        if tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM stock WHERE balance<0)",
            [],
            |r| r.get::<_, bool>(0),
        )? {
            return Err("Insufficient stock".into());
        }

        Ok(entry)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Part, initialize};

    #[test]
    fn empty_order_can_be_filled_and_cleared() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let id = lib
            .save(Part {
                id: -1,
                name: "Part".into(),
                category: "Lab".into(),
                ..Default::default()
            })?
            .id;
        let mut order=lib.save_entry(serde_json::from_value(serde_json::json!({"id":-1,"revision":0,"name":"Header","kind":"purchase","status":"received"}))?)?;
        order.lines.push(Line {
            component: id,
            quantity: 2,
            currency: "UAH".into(),
            rate: 10000,
            ..Default::default()
        });
        order = lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 2);
        order.lines.clear();
        lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 0);
        Ok(())
    }
    #[test]
    fn custom_receipts_recalculate_existing_orders_and_protect_expenses() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let id = lib
            .save(Part {
                id: -1,
                name: "X".into(),
                category: "A".into(),
                ..Default::default()
            })?
            .id;
        let mut settings=lib.save_entry(serde_json::from_value(serde_json::json!({"id":-1,"revision":0,"kind":"reference","name":"purchases","fields":["Here"]}))?)?;
        let order = serde_json::json!({"id":-1,"revision":0,"kind":"purchase","name":"Order","status":"Here","lines":[{"component":id,"quantity":3,"rate":10000,"currency":"UAH"}]});
        lib.save_entry(serde_json::from_value(order.clone())?)?;
        assert_eq!(lib.cards()?[0].stock, 0);
        settings.receipts.push("Here".into());
        settings = lib.save_entry(settings)?;
        assert_eq!(lib.cards()?[0].stock, 3);
        lib.save_entry(serde_json::from_value(order)?)?;
        let project = lib.save_entry(serde_json::from_value(
            serde_json::json!({"id":-1,"revision":0,"kind":"project","name":"P"}),
        )?)?;
        lib.save_entry(serde_json::from_value(serde_json::json!({"id":-1,"revision":0,"kind":"expense","project":project.id,"name":"Use","lines":[{"component":id,"quantity":1}]}))?)?;
        settings.receipts.clear();
        assert!(lib.save_entry(settings).is_err());
        assert_eq!(lib.cards()?[0].stock, 5);
        Ok(())
    }
    #[test]
    fn rename_updates_linked_cards_and_checks_slug_uniqueness() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let mut a = lib.save_entry(serde_json::from_value(
            serde_json::json!({"id":-1,"revision":0,"kind":"category","name":"Old","slug":"old"}),
        )?)?;
        let card = lib.save(Part {
            id: -1,
            name: "Sensor".into(),
            category: a.name.clone(),
            slug: "sensor".into(),
            ..Default::default()
        })?;
        assert!(
            lib.save_entry(Entry {
                id: -1,
                revision: 0,
                name: "Other".into(),
                ..a.clone()
            })
            .is_err()
        );
        assert!(
            lib.save(Part {
                id: -1,
                revision: 0,
                name: "Second".into(),
                ..card.clone()
            })
            .is_err()
        );
        a.name = "New".into();
        lib.save_entry(a)?;
        assert_eq!(lib.cards()?[0].category, "New");
        assert_eq!(lib.cards()?[0].revision, 2);
        assert!(lib.save(card).is_err());
        Ok(())
    }
    #[test]
    fn matching_names_keep_branches_independent() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let category = |name: &str, parent: Option<i64>| -> Result<Entry> {
            Ok(serde_json::from_value(
                serde_json::json!({"id":-1,"revision":0,"kind":"category","name":name,"parent":parent,"fields":["Size"]}),
            )?)
        };
        let a = lib.save_entry(category("A", None)?)?;
        let b = lib.save_entry(category("B", None)?)?;
        assert!(lib.save_entry(category("a", None)?).is_err());
        let left = lib.save_entry(category("Тест", Some(a.id))?)?;
        let right = lib.save_entry(category("Тест", Some(b.id))?)?;
        assert_ne!(left.category_key(), right.category_key());
        assert!(lib.save_entry(category("тест", Some(a.id))?).is_err());
        let mut duplicate = right.clone();
        duplicate.fields.push("size".into());
        assert!(lib.save_entry(duplicate).is_err());
        let revisions = lib
            .entries()?
            .iter()
            .map(|e| (e.id, e.revision))
            .collect::<Vec<_>>();
        assert!(
            lib.move_category(right.id, Some(a.id), &[left.id, right.id], &revisions)
                .is_err()
        );
        for row in [&left, &right] {
            lib.save(Part {
                id: -1,
                name: row.category_key().clone(),
                category: row.category_key().clone(),
                ..Default::default()
            })?;
        }
        assert_eq!(lib.category_fields()?.len(), 4);
        lib.save_entry(Entry {
            name: "Renamed".into(),
            ..right
        })?;
        let cards = lib.parts()?;
        assert!(
            cards
                .iter()
                .any(|p| p.name == "Тест" && p.category == "Тест")
        );
        assert!(
            cards
                .iter()
                .any(|p| p.name != "Тест" && p.category == "Renamed")
        );
        Ok(())
    }
    #[test]
    fn category_moves_are_atomic_and_keep_descendants_and_ranks() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let create = |name: &str, parent: Option<i64>| -> Result<Entry> {
            Ok(serde_json::from_value(
                serde_json::json!({"id":-1,"revision":0,"kind":"category","name":name,"parent":parent}),
            )?)
        };
        let a = lib.save_entry(create("A", None)?)?.id;
        let b = lib.save_entry(create("B", None)?)?.id;
        let c = lib.save_entry(create("C", Some(a))?)?.id;
        let rev = [(a, 1), (b, 1), (c, 1)];
        assert!(lib.move_category(a, Some(c), &[a], &rev).is_err());
        assert!(lib.move_category(a, None, &[a, a], &rev).is_err());
        assert!(lib.move_category(a, Some(999), &[a], &rev).is_err());
        lib.move_category(a, Some(b), &[a], &rev)?;
        assert!(lib.move_category(a, None, &[a, b], &rev).is_err());
        let rows = categories(&lib.db)?;
        assert_eq!(lineage(&rows, &rows[&c])?.len(), 3);
        lib.move_category(a, None, &[b, a], &[(a, 2), (b, 1), (c, 1)])?;
        drop(lib);
        let mut lib = Library::open(dir.path())?;
        let rows = categories(&lib.db)?;
        assert_eq!(rows[&b].category_order, 1);
        assert_eq!(rows[&a].parent, None);
        assert_eq!(rows[&c].parent, Some(a));
        let mut edit = rows[&a].clone();
        edit.category_order = 0;
        assert_eq!(lib.save_entry(edit)?.category_order, 2);
        Ok(())
    }
    #[test]
    fn batch_notes_roll_back_and_timestamps_are_authoritative() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let note: Entry = serde_json::from_value(
            serde_json::json!({"id":-1,"revision":0,"kind":"note","name":"one","createdAt":1}),
        )?;
        let mut pair = lib.save_notes(vec![
            note.clone(),
            Entry {
                name: "two".into(),
                ..note
            },
        ])?;
        let created = pair[0].created_at.unwrap();
        assert!(created > 1);
        pair[0].created_at = Some(1);
        pair[0].notes = "new".into();
        pair[1].revision = 0;
        assert!(lib.save_notes(pair.clone()).is_err());
        assert!(lib.entries()?.iter().all(|e| e.revision == 1));
        pair[1].revision = 1;
        let saved = lib.save_notes(pair)?;
        assert_eq!(saved[0].created_at, Some(created));
        assert!(saved[0].updated_at.unwrap() >= created);
        assert_eq!(saved[0].notes, "new");
        Ok(())
    }
    #[test]
    fn note_order_survives_reopen_and_edits_and_rejects_stale_lists() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        let note = |name: &str| -> Result<Entry> {
            Ok(serde_json::from_value(
                serde_json::json!({"id":-1,"revision":0,"kind":"note","name":name}),
            )?)
        };
        let a = lib.save_entry(note("A")?)?;
        let b = lib.save_entry(note("B")?)?;
        assert_eq!(lib.entries()?[0].id, b.id);
        let order = [(a.id, 1), (b.id, 1)];
        assert!(lib.reorder_notes(&order[..1]).is_err());
        assert!(lib.reorder_notes(&[order[0], order[0]]).is_err());
        lib.reorder_notes(&order)?;
        drop(lib);
        let mut lib = Library::open(tmp.path())?;
        assert!(lib.reorder_notes(&order).is_err());
        assert!(lib.save_entry(a.clone()).is_err());
        let mut first = lib.entries()?.remove(0);
        assert_eq!(first.id, a.id);
        first.notes = "Edited".into();
        first.note_order = 100;
        lib.save_entry(first)?;
        let c = lib.save_entry(note("C")?)?;
        assert!(lib.reorder_notes(&[(b.id, 2), (a.id, 3)]).is_err());
        let rows = lib.entries()?;
        assert_eq!(
            rows.iter().map(|row| row.id).collect::<Vec<_>>(),
            [c.id, a.id, b.id]
        );
        assert_eq!(rows[1].notes, "Edited");
        Ok(())
    }
    #[test]
    fn custom_status_lists_preserve_order_and_require_a_default() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        for name in ["projects", "components"] {
            let mut list: Entry = serde_json::from_value(
                serde_json::json!({"id":-1,"revision":0,"kind":"reference","name":name}),
            )?;
            assert!(lib.save_entry(list.clone()).is_err());
            list.fields = vec!["Review".into(), "Active".into()];
            lib.save_entry(list)?;
        }
        drop(lib);
        let entries = Library::open(tmp.path())?.entries()?;
        assert_eq!(entries.len(), 2);
        assert!(entries.iter().all(|e| e.fields == ["Review", "Active"]));
        Ok(())
    }
    #[test]
    fn category_inheritance_and_cycles() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let root=lib.save_entry(serde_json::from_value(serde_json::json!({"id":-1,"revision":0,"kind":"category","name":"Root","fields":["A"]}))?)?;
        let child = lib.save_entry(Entry {
            id: -1,
            revision: 0,
            parent: Some(root.id),
            name: "Child".into(),
            fields: vec!["B".into()],
            ..root.clone()
        })?;
        let leaf = lib.save_entry(Entry {
            id: -1,
            revision: 0,
            parent: Some(child.id),
            name: "Leaf".into(),
            fields: vec!["A".into(), "C".into()],
            ..root.clone()
        })?;
        for parent in [root.id, leaf.id, 500] {
            assert!(
                lib.save_entry(Entry {
                    parent: Some(parent),
                    ..root.clone()
                })
                .is_err()
            );
        }
        assert_eq!(lib.category_fields()?["Leaf"], ["A", "B", "C"]);
        let target = tempfile::tempdir()?;
        let archive = lib.archive(target.path())?;
        let restored = Library::open(&crate::archive::restore(&archive, target.path())?)?;
        assert_eq!(restored.category_fields()?, lib.category_fields()?);
        lib.save_entry(Entry {
            parent: None,
            ..child
        })?;
        assert_eq!(lib.category_fields()?["Leaf"], ["B", "A", "C"]);
        Ok(())
    }
    #[test]
    fn purchase_copies_preserve_prices_and_post_combined_quantity_once() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        let part = lib.save(Part {
            id: -1,
            name: "Demo".into(),
            category: "Test".into(),
            ..Default::default()
        })?;
        let mut order: Entry = serde_json::from_value(
            serde_json::json!({"kind":"purchase","id":-1,"name":"Test","revision":0,"status":"Packed","lines":[{"component":part.id,"quantity":2,"amount":50,"currency":"UAH","rate":10000}]}),
        )?;
        assert!(lib.save_entry(order.clone()).is_err());
        let mut list: Entry = serde_json::from_value(
            serde_json::json!({"id":-1,"name":"purchases","kind":"reference","revision":0,"fields":["Received"]}),
        )?;
        assert!(lib.save_entry(list.clone()).is_err());
        list.fields = vec!["Packed".into()];
        let mut list = lib.save_entry(list)?;
        order.lines.push(Line {
            quantity: 3,
            amount: 70,
            seller_url: "https://example.com".into(),
            ..order.lines[0].clone()
        });
        order = lib.save_entry(order)?;
        list.fields = vec!["Shipped".into()];
        lib.save_entry(list)?;
        order = lib.save_entry(order)?;
        order.status = "in_transit".into();
        order = lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 0);
        order.status = "received".into();
        order = lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 5);
        order = lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 5);
        let stored = lib
            .entries()?
            .into_iter()
            .find(|e| e.id == order.id)
            .unwrap();
        assert_eq!(stored.lines[1].amount, 70);
        assert_eq!(stored.lines[1].seller_url, "https://example.com");
        order.lines.remove(0);
        lib.save_entry(order)?;
        assert_eq!(lib.cards()?[0].stock, 3);
        Ok(())
    }
    #[test]
    fn receiving_planning_spending_and_reversals() -> Result<()> {
        let db = Connection::open_in_memory()?;
        initialize(&db)?;
        let mut lib = Library {
            db,
            root: Default::default(),
        };
        let part = lib.save(Part {
            id: -1,
            name: "A".into(),
            category: "C".into(),
            ..Default::default()
        })?;
        let base: Entry = serde_json::from_value(
            serde_json::json!({"id":-1,"revision":0,"name":"Kit","kind":"project","lines":[{"component":part.id,"quantity":3,"currency":"UAH","rate":10000}]}),
        )?;
        let project = lib.save_entry(base.clone())?;
        let order = lib.save_entry(Entry {
            kind: Kind::Purchase,
            status: "ordered".into(),
            ..base.clone()
        })?;
        assert_eq!(lib.parts()?[0].stock, 0);
        let received = lib.save_entry(Entry {
            status: "received".into(),
            ..order.clone()
        })?;
        assert!(lib.save_entry(order).is_err());
        assert_eq!(lib.parts()?[0].stock, 3);
        let expense = lib.save_entry(Entry {
            kind: Kind::Expense,
            project: Some(project.id),
            ..base
        })?;
        assert!(
            lib.save_entry(Entry {
                status: "ordered".into(),
                ..received
            })
            .is_err()
        );
        assert_eq!(lib.parts()?[0].stock, 0);
        let other = lib.save_entry(Entry {
            name: "Other".into(),
            id: -1,
            revision: 0,
            ..project
        })?;
        let mut revised = expense;
        revised.project = Some(other.id);
        revised.notes = "Correction".into();
        revised.lines[0].quantity = 4;
        assert!(lib.save_entry(revised.clone()).is_err());
        assert_eq!(lib.parts()?[0].stock, 0);
        assert_ne!(
            lib.entries()?
                .into_iter()
                .find(|e| e.id == revised.id)
                .unwrap()
                .project,
            revised.project
        );
        revised.lines[0].quantity = 2;
        let saved = lib.save_entry(revised)?;
        let stored = lib
            .entries()?
            .into_iter()
            .find(|e| e.id == saved.id)
            .unwrap();
        assert_eq!(stored.project, Some(other.id));
        assert_eq!(stored.notes, "Correction");
        lib.save_entry(stored)?;
        assert_eq!(lib.parts()?[0].stock, 1);
        assert_eq!(lib.save(lib.parts()?.remove(0))?.stock, 1);
        Ok(())
    }
}
