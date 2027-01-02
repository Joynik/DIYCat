//! Revision-checked removal. Never unlink media shared by another record or revision.
use super::{Library, Result};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    Component,
    Note,
    Purchase,
    Expense,
    Project,
    Category,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Removal {
    pub kind: Target,
    pub id: i64,
    pub revision: i64,
    pub balances: BTreeMap<i64, i64>,
}

// Keep high-water marks without keeping deleted documents. Existing libraries have no such row.
fn state(db: &Connection) -> Result<(i64, i64, i64)> {
    if !db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='removal_state')",
        [],
        |r| r.get::<_, bool>(0),
    )? {
        return Ok((0, 0, 0));
    }
    Ok(db.query_row(
        "SELECT component,entry,generation FROM removal_state WHERE id=1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?)
}
pub(super) fn next_component(db: &Connection) -> Result<i64> {
    Ok(db.query_row(
        "SELECT max(coalesce(max(id),0),?1)+1 FROM components",
        [state(db)?.0],
        |r| r.get(0),
    )?)
}
pub(super) fn next_entry(db: &Connection) -> Result<i64> {
    Ok(db.query_row(
        "SELECT max(coalesce(max(id),0),?1)+1 FROM entries",
        [state(db)?.1],
        |r| r.get(0),
    )?)
}
pub(super) fn generation(db: &Connection) -> Result<i64> {
    Ok(state(db)?.2)
}

pub(super) const INSTALL: &str = "CREATE TABLE IF NOT EXISTS removal_state(
                id INTEGER PRIMARY KEY CHECK(id=1),
                component INTEGER NOT NULL,
                entry INTEGER NOT NULL,
                generation INTEGER NOT NULL
             ) STRICT;";

impl Library {
    pub fn remove_record(&mut self, request: Removal) -> Result<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        Self::remove_in(&tx, request)?;
        tx.commit()?;
        Ok(())
    }

    pub fn review_removal(
        &mut self,
        kind: Target,
        id: i64,
        revision: i64,
        confirm: Option<&str>,
    ) -> Result<Value> {
        self.reviewed(("remove",kind,id,revision),confirm,|tx,_,_|{
            let component=matches!(kind,Target::Component);
            let query=if component {"SELECT document FROM components WHERE id=? AND revision=?"}else{"SELECT document FROM entries WHERE id=? AND revision=?"};
            let doc:String=tx.query_row(query,params![id,revision],|r|r.get(0)).optional()?.ok_or("Missing record or stale revision")?;
            let doc:Value=serde_json::from_str(&doc)?;
            let history = match kind {
                Target::Component => tx.query_row("SELECT count(*) FROM changes WHERE component_id=?",[id],|r|r.get::<_,i64>(0))?,
                Target::Project if tx.table_exists(None,"project_changes")? => tx.query_row("SELECT count(*) FROM project_changes WHERE project_id=?",[id],|r|r.get(0))?,
                _ => 0,
            };
            let before=json!({"kind":kind,"id":id,"revision":revision,"name":doc["name"],
                "photos":doc["photos"].as_array().map_or(0,Vec::len),
                "documents":doc["documents"].as_array().map_or(0,Vec::len),
                "history":history});
            let mut balances=BTreeMap::new();
            if matches!(kind,Target::Purchase|Target::Expense){
                balances=tx.prepare("SELECT component_id,balance FROM positions JOIN stock USING(component_id) WHERE entry_id=? AND movement<>0")?
                    .query_map([id],|r|Ok((r.get(0)?,r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
            }
            Self::remove_in(tx, Removal{kind,id,revision,balances:balances.clone()})?;
            let mut changes=Vec::new();
            for (component,prior) in balances {
                let after=tx.query_row("SELECT balance FROM stock WHERE component_id=?",[component],|r|r.get::<_,i64>(0)).optional()?.unwrap_or_default();
                changes.push(json!({"component":component,"before":prior,"after":after}));
            }
            Ok(json!({"operation":"remove","before":before,"after":null,"balances":changes}))
        })
    }

    fn remove_in(tx: &Connection, request: Removal) -> Result<()> {
        let Removal {
            kind,
            id,
            revision,
            balances,
        } = request;
        let component = matches!(kind, Target::Component);
        let stale = "Record or stock changed. Refresh the library and review again.";
        match kind {
            Target::Component => {
                if tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM positions WHERE component_id=?)",
                    [id],
                    |r| r.get::<_, bool>(0),
                )? {
                    return Err(
                        "Remove component references from projects, purchases and expenses first."
                            .into(),
                    );
                }
                tx.execute("DELETE FROM changes WHERE component_id=?", [id])?;
                if tx.execute(
                    "DELETE FROM components WHERE id=? AND revision=?",
                    params![id, revision],
                )? != 1
                {
                    return Err(stale.into());
                }
            }
            Target::Note
            | Target::Purchase
            | Target::Expense
            | Target::Project
            | Target::Category => {
                let key = match kind {
                    Target::Note => "note",
                    Target::Purchase => "purchase",
                    Target::Expense => "expense",
                    Target::Project => "project",
                    Target::Category => "category",
                    Target::Component => unreachable!(),
                };
                if !tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM entries WHERE id=? AND revision=? AND kind=?)",
                    params![id, revision, key],
                    |r| r.get::<_, bool>(0),
                )? {
                    return Err(stale.into());
                }
                if matches!(kind,Target::Category) && tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM entries WHERE kind='category' AND json_extract(document,'$.parent')=?1)
                    OR EXISTS(SELECT 1 FROM components WHERE category=(SELECT coalesce(json_extract(document,'$.categoryKey'),json_extract(document,'$.name')) FROM entries WHERE id=?1))",
                    [id],|r|r.get::<_,bool>(0))?{
                    return Err("Move subcategories and components first.".into());
                }
                if matches!(kind, Target::Project) {
                    if tx.query_row("SELECT EXISTS(SELECT 1 FROM entries WHERE kind='expense' AND json_extract(document,'$.project')=?)",[id],|r|r.get::<_,bool>(0))?{
                        return Err("An expense still refers to this project.".into());
                    }
                    tx.execute(
                        "DELETE FROM positions WHERE entry_id=? AND movement=0",
                        [id],
                    )?;
                }
                if matches!(kind, Target::Purchase | Target::Expense) {
                    let expense = matches!(kind, Target::Expense);
                    let mut query = tx.prepare(
                        "SELECT p.component_id,s.balance,p.quantity
                         FROM positions p JOIN stock s USING(component_id)
                         WHERE p.entry_id=? AND p.movement=?",
                    )?;
                    let mut affected = BTreeMap::new();
                    for row in query.query_map([id, if expense { -1 } else { 1 }], |r| {
                        Ok((
                            r.get::<_, i64>(0)?,
                            r.get::<_, i64>(1)?,
                            r.get::<_, i64>(2)?,
                        ))
                    })? {
                        let (part, balance, quantity) = row?;
                        if !expense && balance < quantity {
                            return Err("Removing this receipt would make stock negative.".into());
                        }
                        if expense && balance > super::MAX_SAFE - quantity {
                            return Err(
                                "Removing this expense would exceed the stock limit.".into()
                            );
                        }
                        affected.insert(part, balance);
                    }
                    if (expense && affected.is_empty()) || balances != affected {
                        return Err(stale.into());
                    }
                    tx.execute("DELETE FROM positions WHERE entry_id=?", [id])?;
                }
                tx.execute("DELETE FROM entries WHERE id=?", [id])?;
            }
        }
        tx.execute_batch(INSTALL)?;
        tx.execute(
            "INSERT INTO removal_state VALUES(1,?,?,1)
             ON CONFLICT(id) DO UPDATE SET
             component=max(component,excluded.component),
             entry=max(entry,excluded.entry), generation=generation+1",
            params![
                if component { id } else { 0 },
                if component { 0 } else { id }
            ],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Entry, Part};
    use serde_json::json;
    fn request(kind: Target, id: i64, revision: i64) -> Removal {
        Removal {
            kind,
            id,
            revision,
            balances: BTreeMap::new(),
        }
    }
    fn part(lib: &mut Library, name: &str) -> Result<Part> {
        lib.save_card(Part {
            id: -1,
            name: name.into(),
            category: "Test".into(),
            ..Default::default()
        })
    }
    fn entry(kind: &str) -> Result<Entry> {
        Ok(serde_json::from_value(
            json!({"id":-1,"revision":0,"kind":kind,"name":"Example"}),
        )?)
    }
    fn line(id: i64, n: i64) -> crate::Line {
        crate::Line {
            component: id,
            quantity: n,
            rate: 10000,
            currency: "UAH".into(),
            ..Default::default()
        }
    }
    #[test]
    fn create_then_delete_invalidates_csv_preview() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let mode = crate::exchange::Scope::Categories;
        let csv = "name,slug\nBoards,boards";
        let preview = lib.import_csv(mode, csv, None)?;
        let note = lib.save_entry(entry("note")?)?;
        lib.remove_record(request(Target::Note, note.id, note.revision))?;
        assert!(lib.import_csv(mode, csv, Some(&preview.token)).is_err());
        assert!(lib.entries()?.is_empty());
        Ok(())
    }
    #[test]
    fn notes_require_matching_kind_and_revision_and_never_reuse_ids() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let first = lib.save_entry(entry("note")?)?;
        let version = lib.revision()?;
        assert!(
            lib.remove_record(request(Target::Purchase, first.id, 1))
                .is_err()
        );
        assert!(
            lib.remove_record(request(Target::Note, first.id, 2))
                .is_err()
        );
        assert_eq!(lib.revision()?, version);
        lib.remove_record(request(Target::Note, first.id, 1))?;
        assert!(lib.entries()?.is_empty());
        drop(lib);
        let mut lib = Library::open(root.path())?;
        let other = lib.save_entry(entry("note")?)?;
        assert!(other.id > first.id);
        assert_ne!(version, lib.revision()?);
        assert!(
            lib.remove_record(request(Target::Note, first.id, 1))
                .is_err()
        );
        assert_eq!(lib.entries()?[0].id, other.id);
        Ok(())
    }
    #[test]
    fn components_keep_history_on_conflict_or_dependency() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let original = part(&mut lib, "A")?;
        let card = lib.save_card(original)?;
        assert!(
            lib.remove_record(request(Target::Component, card.id, 1))
                .is_err()
        );
        assert_eq!(lib.history(card.id)?.len(), 2);
        let mut project = lib.save_entry(Entry {
            lines: vec![line(card.id, 2)],
            ..entry("project")?
        })?;
        assert!(
            lib.remove_record(request(Target::Component, card.id, 2))
                .is_err()
        );
        project.lines.clear();
        lib.save_entry(project)?;
        let order = lib.save_entry(Entry {
            lines: vec![line(card.id, 2)],
            status: "ordered".into(),
            ..entry("purchase")?
        })?;
        assert!(
            lib.remove_record(request(Target::Component, card.id, 2))
                .is_err()
        );
        lib.remove_record(request(Target::Purchase, order.id, 1))?;
        assert_eq!(lib.history(card.id)?.len(), 2);
        lib.remove_record(request(Target::Component, card.id, 2))?;
        assert!(lib.history(card.id)?.is_empty());
        assert!(lib.cards()?.is_empty());
        let backup = tempfile::tempdir()?;
        let mut restored = Library::open(&crate::archive::restore(
            &lib.archive(backup.path())?,
            backup.path(),
        )?)?;
        assert!(part(&mut restored, "B")?.id > card.id);
        assert!(restored.save_card(card).is_err());
        Ok(())
    }
    #[test]
    fn receipt_checks_all_balances_and_reverses_duplicates_atomically() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let a = part(&mut lib, "A")?.id;
        let b = part(&mut lib, "B")?.id;
        let receipt = lib.save_entry(Entry {
            lines: vec![line(a, 3), line(a, 2), line(b, 1)],
            status: "received".into(),
            ..entry("purchase")?
        })?;
        let project = lib.save_entry(entry("project")?)?;
        lib.save_entry(Entry {
            project: Some(project.id),
            lines: vec![line(b, 1)],
            ..entry("expense")?
        })?;
        let delete = |count| -> Result<Removal> {
            Ok(serde_json::from_value(
                json!({"kind":"purchase","id":receipt.id,"revision":1,"balances":{a.to_string():5,b.to_string():count}}),
            )?)
        };
        let before = lib.revision()?;
        assert!(lib.remove_record(delete(0)?).is_err());
        assert_eq!(before, lib.revision()?);
        assert_eq!(crate::ledger::balances(&lib.db)?[&a], 5);
        lib.save_entry(Entry {
            lines: vec![line(b, 3)],
            status: "received".into(),
            ..entry("purchase")?
        })?;
        assert!(lib.remove_record(delete(0)?).is_err());
        lib.remove_record(delete(3)?)?;
        let stock = crate::ledger::balances(&lib.db)?;
        assert!(!stock.contains_key(&a));
        assert_eq!(stock[&b], 2);
        assert!(lib.remove_record(delete(3)?).is_err());
        Ok(())
    }

    #[test]
    fn undo_expense_uses_saved_lines_and_checks_revision_and_all_balances() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let a = part(&mut lib, "A")?.id;
        let b = part(&mut lib, "B")?.id;
        lib.save_entry(Entry {
            lines: vec![line(a, 5), line(b, 3)],
            status: "received".into(),
            ..entry("purchase")?
        })?;
        let project = lib.save_entry(Entry {
            lines: vec![line(a, 2), line(b, 3)],
            ..entry("project")?
        })?;
        let expense = lib.save_entry(Entry {
            project: Some(project.id),
            lines: project.lines.clone(),
            ..entry("expense")?
        })?;
        lib.save_entry(Entry {
            lines: vec![line(a, 1)],
            ..project
        })?;
        let undo = |revision, stock| Removal {
            balances: BTreeMap::from([(a, 3), (b, stock)]),
            ..request(Target::Expense, expense.id, revision)
        };
        let before = lib.revision()?;
        assert!(lib.remove_record(undo(2, 0)).is_err());
        assert!(
            lib.remove_record(request(Target::Expense, expense.id, 1))
                .is_err()
        );
        assert!(
            lib.remove_record(request(Target::Purchase, expense.id, 1))
                .is_err()
        );
        assert_eq!(before, lib.revision()?);
        lib.save_entry(Entry {
            lines: vec![line(b, 4)],
            status: "received".into(),
            ..entry("purchase")?
        })?;
        assert!(lib.remove_record(undo(1, 0)).is_err());
        assert_eq!(
            crate::ledger::balances(&lib.db)?,
            BTreeMap::from([(a, 3), (b, 4)])
        );
        lib.remove_record(undo(1, 4))?;
        assert!(lib.remove_record(undo(1, 4)).is_err());
        assert_eq!(
            crate::ledger::balances(&lib.db)?,
            BTreeMap::from([(a, 5), (b, 7)])
        );
        Ok(())
    }

    #[test]
    fn protected_projects_and_categories_recheck_links_on_delete() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let parent = lib.save_entry(Entry {
            name: "Test".into(),
            ..entry("category")?
        })?;
        let child = lib.save_entry(Entry {
            parent: Some(parent.id),
            ..entry("category")?
        })?;
        let delete = |kind, id| request(kind, id, 1);
        assert!(
            lib.remove_record(delete(Target::Category, parent.id))
                .is_err()
        );
        lib.remove_record(delete(Target::Category, child.id))?;
        let id = part(&mut lib, "Demo")?.id;
        assert!(
            lib.remove_record(delete(Target::Category, parent.id))
                .is_err()
        );
        let project = lib.save_entry(Entry {
            lines: vec![line(id, 1)],
            ..entry("project")?
        })?;
        lib.remove_record(delete(Target::Project, project.id))?;
        lib.save_entry(Entry {
            status: "received".into(),
            lines: vec![line(id, 2)],
            ..entry("purchase")?
        })?;
        let project = lib.save_entry(entry("project")?)?;
        lib.save_entry(Entry {
            project: Some(project.id),
            lines: vec![line(id, 1)],
            ..entry("expense")?
        })?;
        assert!(
            lib.remove_record(delete(Target::Project, project.id))
                .is_err()
        );
        assert_eq!(crate::ledger::balances(&lib.db)?[&id], 1);
        Ok(())
    }
}
