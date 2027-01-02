use super::*;
use crate::{Part, initialize};

#[test]
fn empty_order_can_be_filled_and_cleared() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let id = lib
        .save_card(Part {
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
        .save_card(Part {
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
    let data = lib.replica()?;
    let stage = lib.stage_replica(&data)?;
    assert_eq!(stage.replica()?, data);
    assert_eq!(stage.cards()?[0].stock, lib.cards()?[0].stock);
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
    let card = lib.save_card(Part {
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
        lib.save_card(Part {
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
    assert!(lib.save_card(card).is_err());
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
        lib.save_card(Part {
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
    let cards = lib.cards()?;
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
    let root = lib.save_entry(serde_json::from_value(
        serde_json::json!({"id":-1,"revision":0,"kind":"category","name":"Root","fields":["A"]}),
    )?)?;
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
    let part = lib.save_card(Part {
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
        staged_files: None,
    };
    let part = lib.save_card(Part {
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
    assert_eq!(lib.cards()?[0].stock, 0);
    let received = lib.save_entry(Entry {
        status: "received".into(),
        ..order.clone()
    })?;
    assert!(lib.save_entry(order).is_err());
    assert_eq!(lib.cards()?[0].stock, 3);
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
    assert_eq!(lib.cards()?[0].stock, 0);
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
    assert_eq!(lib.cards()?[0].stock, 0);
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
    assert_eq!(lib.cards()?[0].stock, 1);
    assert_eq!(lib.save_card(lib.cards()?.remove(0))?.stock, 1);
    Ok(())
}
