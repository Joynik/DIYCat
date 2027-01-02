use super::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use exchange::Scope;
use serde_json::json;
fn card() -> Part {
    Part {
        id: -1,
        name: "Chip".into(),
        category: "Lab".into(),
        slug: "chip".into(),
        ..Default::default()
    }
}
fn image() -> Result<String> {
    let mut p = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(3, 3).write_to(&mut p, image::ImageFormat::Png)?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(p.into_inner())
    ))
}
fn category(lib: &mut Library) -> Result<Entry> {
    lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"name":"Lab","kind":"category","slug":"lab"}),
    )?)
}
#[test]
fn history_images_required_for_archive_and_preview() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    lib.save_card(Part {
        photos: vec![image()?],
        ..card()
    })?;
    let mut old = lib.cards()?.remove(0);
    let current = lib.save_card(Part {
        photos: vec![],
        ..old.clone()
    })?;
    let good = lib.archive(out.path())?;
    fs::remove_file(root.path().join("images").join(&old.photos[0]))?;
    old.revision = current.revision;
    assert!(lib.archive(out.path()).is_err());
    assert!(lib.preview(old).is_err());
    assert!(good.exists());
    assert_eq!(fs::read_dir(out.path())?.count(), 1);
    Ok(())
}
#[test]
fn missing_project_image_blocks_copy() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let project = lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"name":"P","kind":"project","photos":[image()?]}),
    )?)?;
    fs::remove_file(root.path().join("images").join(&project.photos[0]))?;
    assert!(lib.relocate_copy(out.path()).is_err());
    assert_eq!(fs::read_dir(out.path())?.count(), 0);
    Ok(())
}
#[test]
fn inconsistent_stock_blocks_archive() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let p = lib.save_card(card())?;
    lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"name":"P","kind":"purchase","status":"received","lines":[{"component":p.id,"quantity":3,"currency":"UAH","rate":10000}]}))?)?;
    lib.archive(out.path())?;
    lib.db.execute("UPDATE positions SET quantity=2", [])?;
    assert!(lib.stage_replica(&lib.replica()?).is_err());
    assert!(lib.archive(out.path()).is_err());
    Ok(())
}
#[test]
fn typed_library_rejects_stale_category() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let c = category(&mut lib)?;
    lib.save_entry(Entry {
        name: "Workshop".into(),
        ..c
    })?;
    assert!(lib.save_card(card()).is_err());
    assert!(lib.cards()?.is_empty());
    Ok(())
}
#[test]
fn legacy_card_preview_returns_error_without_rules() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let scope = Scope::Card(lib.save_card(card())?.id);
    assert!(
        lib.import_csv(scope, "name,slug\nChip,chip\n", None)
            .is_err()
    );
    Ok(())
}
#[test]
fn existing_duplicates_round_trip_without_permitting_new_conflicts() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    category(&mut lib)?;
    lib.save_card(card())?;
    lib.save_card(Part {
        slug: "second".into(),
        ..card()
    })?;
    let csv = lib.export_csv(Scope::Products)?.csv.unwrap();
    let rev = lib.revision()?;
    let check = lib.import_csv(Scope::Products, &csv, None)?;
    lib.import_csv(Scope::Products, &csv, Some(&check.token))?;
    assert_eq!(lib.revision()?, rev);
    assert!(
        lib.import_csv(
            Scope::Products,
            "name,slug,category_slug\nChip,third,lab",
            None
        )
        .is_err()
    );
    Ok(())
}
#[test]
fn preview_checks_slug_and_stock() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let p = lib.save_card(card())?;
    assert!(lib.preview(card()).is_err());
    assert!(lib.preview(Part { stock: 2, ..p }).is_err());
    Ok(())
}
#[test]
fn invalid_date_price_and_link_roll_back() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let p = lib.save_card(card())?;
    let mut purchase: Entry = serde_json::from_value(
        json!({"id":-1,"revision":0,"name":"P","kind":"purchase","status":"received","date":"2026-02-29","lines":[{"component":p.id,"quantity":1000000000,"currency":"UAH","rate":10000}]}),
    )?;
    assert!(lib.save_entry(purchase.clone()).is_err());
    purchase.date = "2024-02-29".into();
    purchase.lines[0].amount = 10000000;
    assert!(lib.save_entry(purchase.clone()).is_err());
    purchase.lines[0].amount = 1;
    purchase.lines[0].url = "broken".into();
    assert!(lib.save_entry(purchase).is_err());
    assert_eq!(lib.cards()?[0].stock, 0);
    Ok(())
}

#[test]
fn preview_session_never_recovers_or_upgrades_unrelated_data() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let uuid = lib.uuid()?;
    let saved = lib.save_card(Part {
        photos: vec![image()?],
        ..card()
    })?;
    assert!(saved.photos[0].ends_with(".webp"));
    assert_eq!(saved.photos, lib.cards()?[0].photos);
    let mut reader = Library::open_checked(root.path(), &uuid, true)?;
    let data = json!([{"sourceId":1,"component":saved.id,"purchasedAt":"2025-03-03","priceMinor":11,"quantity":2}]);
    let before = fs::read(root.path().join(DB))?;
    let result = reader.legacy_purchases(data, None)?;
    assert_eq!(result["balances"][0]["after"], 2);
    assert_eq!(fs::read(root.path().join(DB))?, before);
    lib.db.pragma_update(None, "user_version", 1)?;
    assert!(Library::open_checked(root.path(), "different", false).is_err());
    assert!(Library::open_checked(root.path(), &uuid, true).is_err());
    assert!(Library::open(root.path()).is_err());
    assert_eq!(
        lib.db
            .pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))?,
        1
    );
    Ok(())
}

#[test]
#[ignore = "Measures 1k and 5k preview and commit against temporary libraries"]
fn batch_scaling() -> Result<()> {
    use std::fmt::Write;
    for size in [1000, 5000] {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        category(&mut lib)?;
        let mut csv = String::from("name,slug,category_slug,article\n");
        for n in 0..size {
            writeln!(csv, "Chip {n},chip-{n},lab,A{n}")?;
        }
        let start = std::time::Instant::now();
        let plan = lib.import_csv(Scope::Products, &csv, None)?;
        assert!(lib.cards()?.is_empty());
        let preview = start.elapsed();
        let start = std::time::Instant::now();
        lib.import_csv(Scope::Products, &csv, Some(&plan.token))?;
        println!(
            "rows={size} preview={preview:?} commit={:?}",
            start.elapsed()
        );
        assert_eq!(lib.cards()?.len(), size);
    }
    Ok(())
}

#[test]
#[ignore = "Run separately under a peak RSS profiler"]
fn shared_photo_archive() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut seed = 913_u32;
    let mut next = || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        (seed >> 24) as u8
    };
    let img = image::RgbImage::from_fn(512, 512, |_, _| image::Rgb([next(), next(), next()]));
    let mut bytes = std::io::Cursor::new(Vec::new());
    img.write_to(&mut bytes, image::ImageFormat::WebP)?;
    let bytes = bytes.into_inner();
    let name = photos::filename(&bytes);
    println!("shared WebP bytes {}", bytes.len());
    fs::write(root.path().join("images").join(&name), bytes)?;
    for id in 0..64 {
        lib.save_card(Part {
            slug: format!("chip-{id}"),
            photos: vec![name.clone()],
            ..card()
        })?;
    }
    assert!(lib.archive(out.path())?.is_file());
    Ok(())
}

#[test]
fn linked_rename_preserves_stock_defaults_history_and_rejects_collisions() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut l = Library::create(root.path())?;
    let p = l.save_card(Part {
        status: "Ready".into(),
        ..card()
    })?;
    let mut status=l.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"reference","name":"purchases","fields":["Done","Pending"],"defaultValue":"Done","labels":{"Done":"Arrived"},"receipts":["Done"]}))?)?;
    l.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"purchase","name":"Order","status":"Done","group":"Market","lines":[{"quantity":5,"currency":"UAH","component":p.id,"rate":10000,"delivery":"Post"}]}))?)?;
    let before = l.revision()?;
    status.field_renames.insert("Done".into(), "Pending".into());
    assert!(l.save_entry(status.clone()).is_err());
    assert_eq!(before, l.revision()?);
    status
        .field_renames
        .insert("Done".into(), "Delivered".into());
    let renamed = l.save_entry(status)?;
    assert_eq!(renamed.labels["Delivered"], "Arrived");
    assert_eq!(renamed.default_value, "Delivered");
    assert_eq!(renamed.receipts, ["Delivered"]);
    for (list, from, to) in [
        ("carriers", "Post", "Courier"),
        ("stores", "Market", "Shop"),
        ("components", "Ready", "Stocked"),
    ] {
        let mut r = l.save_entry(serde_json::from_value(
            json!({"id":-1,"revision":0,"kind":"reference","name":list,"fields":[from]}),
        )?)?;
        r.field_renames.insert(from.into(), to.into());
        l.save_entry(r)?;
    }
    let purchase = l
        .entries()?
        .into_iter()
        .find(|e| e.kind == Kind::Purchase)
        .unwrap();
    assert_eq!(purchase.status, "Delivered");
    assert_eq!(purchase.group, "Shop");
    assert_eq!(purchase.lines[0].delivery, "Courier");
    let saved = &l.cards()?[0];
    assert_eq!(saved.stock, 5);
    assert_eq!(saved.status, "Stocked");
    assert_eq!(l.history(p.id)?.len(), 2);
    Ok(())
}

#[test]
fn organizer_mapping_survives_backup_and_rejects_conflicts() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut lib = Library::create(tmp.path())?;
    let part = lib.save_card(Part {
        location: "Shelf 1".into(),
        ..card()
    })?;
    let mut row = json!({"id":-1,"revision":0,"name":"organizers","kind":"reference",
        "organizers":[{"name":"Lab","rows":2,"columns":2,"bins":["","","Shelf 1","A-04"]}]});
    let saved = lib.save_entry(serde_json::from_value(row.clone())?)?;
    let saved_json = serde_json::to_value(&saved)?;
    assert_eq!(saved_json["organizers"], row["organizers"]);
    row["id"] = json!(saved.id);
    row["revision"] = json!(saved.revision);
    for bad in [
        json!({"name":"Toolbox","rows":1,"columns":1,"bins":["shelf 1"]}),
        json!({"name":"LAB","rows":1,"columns":1,"bins":["B"]}),
        json!({"name":"B","rows":1,"columns":2,"bins":["B"]}),
        json!({"name":"B","rows":0,"columns":2,"bins":[]}),
        json!({"name":"B","rows":1,"columns":1,"bins":[" B"]}),
    ] {
        let mut next = row.clone();
        next["organizers"].as_array_mut().unwrap().push(bad);
        assert!(lib.save_entry(serde_json::from_value(next)?).is_err());
    }
    let out = tempfile::tempdir()?;
    let zip = lib.archive(out.path())?;
    let dest = tempfile::tempdir()?;
    let restored = Library::open(&archive::restore(&zip, dest.path())?)?;
    assert_eq!(
        serde_json::to_value(&restored.entries()?[0])?["organizers"],
        row["organizers"]
    );
    row["organizers"] = json!([]);
    lib.save_entry(serde_json::from_value(row.clone())?)?;
    assert!(lib.save_entry(serde_json::from_value(row)?).is_err());
    assert_eq!(lib.cards()?[0].location, "Shelf 1");
    assert_eq!(lib.history(part.id)?.len(), 1);
    Ok(())
}

#[test]
fn retiring_suggestions_preserves_order_identity_and_balance() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let component = lib.save_card(card())?;
    let mut lists = Vec::new();
    for (name, value) in [("stores", "Market"), ("carriers", "Post")] {
        lists.push(lib.save_entry(serde_json::from_value(json!({
            "id":-1,"revision":0,"kind":"reference","name":name,"fields":[value]
        }))?)?);
    }
    let order=lib.save_entry(serde_json::from_value(json!({
        "id":-1,"revision":0,"kind":"purchase","name":"Supplies","status":"received","group":"Market",
        "lines":[{"component":component.id,"quantity":2,"currency":"UAH","rate":10000,"delivery":"Post"}]
    }))?)?;
    for mut list in lists {
        list.fields.clear();
        let id = list.id;
        let saved = lib.save_entry(list)?;
        assert!(saved.fields.is_empty());
        assert_eq!(saved.id, id);
    }
    drop(lib);
    let reopened = Library::open(root.path())?;
    let saved = reopened
        .entries()?
        .into_iter()
        .find(|row| row.id == order.id)
        .unwrap();
    assert_eq!(saved.revision, order.revision);
    assert_eq!(saved.group, "Market");
    assert_eq!(saved.lines[0].delivery, "Post");
    assert_eq!(saved.lines[0].component, component.id);
    assert_eq!(reopened.cards()?[0].stock, 2);
    Ok(())
}

#[test]
fn receipt_preview_is_bound_to_original_folder_even_when_opened_read_only() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut original = Library::create(root.path())?;
    let part = original.save_card(card())?;
    let mut copy = Library::open(&original.relocate_copy(out.path())?)?;
    let mut reader = Library::inspect(root.path())?;
    let input = json!([{"sourceId":1,"component":part.id,"quantity":2,"priceMinor":50,"purchasedAt":"2025-03-02"}]);
    let preview = reader.legacy_purchases(input.clone(), None)?;
    let token = preview["token"].as_str().unwrap();
    assert!(copy.legacy_purchases(input.clone(), Some(token)).is_err());
    assert_eq!(copy.cards()?[0].stock, 0);
    original.legacy_purchases(input, Some(token))?;
    assert_eq!(original.cards()?[0].stock, 2);
    assert_eq!(original.card(part.id)?.stock, 2);
    Ok(())
}

#[test]
fn csv_preview_is_bound_to_original_folder() -> Result<()> {
    let root = tempfile::tempdir()?;
    let out = tempfile::tempdir()?;
    let mut original = Library::create(root.path())?;
    let mut copy = Library::open(&original.relocate_copy(out.path())?)?;
    let csv = "name,slug\nLab,lab\n";
    let preview = original.import_csv(Scope::Categories, csv, None)?;
    assert!(
        copy.import_csv(Scope::Categories, csv, Some(&preview.token))
            .is_err()
    );
    assert!(copy.entries()?.is_empty());
    original.import_csv(Scope::Categories, csv, Some(&preview.token))?;
    assert_eq!(original.entries()?.len(), 1);
    Ok(())
}

fn empty_measurement(lib: &mut Library) -> Result<(Entry, Part)> {
    let cat=lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"category","name":"Lab","slug":"lab","fields":["Voltage"],"rules":{"Voltage":{"kind":"number","units":["V","mV"]}}}))?)?;
    let mut part = card();
    part.units.insert("Voltage".into(), "mV".into());
    Ok((cat, lib.save_card(part)?))
}
#[test]
fn empty_measurement_round_trips_without_inventing_values_or_revisions() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let (_, part) = empty_measurement(&mut lib)?;
    for scope in [Scope::Card(part.id), Scope::Products] {
        let text = lib.export_csv(scope)?.csv.unwrap();
        let preview = lib.import_csv(scope, &text, None)?;
        lib.import_csv(scope, &text, Some(&preview.token))?;
        let current = &lib.cards()?[0];
        assert_eq!(current.units["Voltage"], "mV");
        assert_eq!(current.values, part.values);
        assert_eq!(current.revision, part.revision);
    }
    Ok(())
}
#[test]
fn removing_a_field_cannot_orphan_a_unit_only_measurement() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let (mut cat, part) = empty_measurement(&mut lib)?;
    cat.fields.clear();
    cat.rules.clear();
    assert!(lib.save_entry(cat.clone()).is_err());
    let mut saved = lib.save_card(part)?;
    saved.units.remove("Voltage");
    let id = lib.save_card(saved)?.id;
    drop(lib);
    let mut reopened = Library::open(root.path())?;
    assert!(reopened.card(id)?.units.is_empty());
    reopened.save_entry(cat)?;
    Ok(())
}

#[test]
fn retired_fields_round_trip_but_cannot_be_edited_by_csv() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let (mut cat, mut part) = empty_measurement(&mut lib)?;
    part.values.insert("Voltage".into(), "543".into());
    let part = lib.save_card(part)?;
    cat.fields.clear();
    cat.rules.clear();
    lib.save_entry(cat)?;
    for scope in [Scope::Products, Scope::Card(part.id)] {
        let text = lib.export_csv(scope)?.csv.unwrap();
        let preview = lib.import_csv(scope, &text, None)?;
        lib.import_csv(scope, &text, Some(&preview.token))?;
        assert_eq!(lib.cards()?[0].revision, part.revision);
        assert!(
            lib.import_csv(scope, &text.replace("543", "123"), None)
                .is_err()
        );
        assert!(
            lib.import_csv(scope, &text.replace("mV", "V"), None)
                .is_err()
        );
    }
    Ok(())
}

#[test]
fn overview_status_codes_keep_their_meaning_in_linked_renames() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let mut statuses = lib.save_entry(serde_json::from_value(json!({
        "id":-1,"revision":0,"kind":"reference","name":"projects","fields":["planned","in_progress"]
    }))?)?;
    for code in ["planned", "in_progress"] {
        let mut change = statuses.clone();
        change.field_renames.insert(code.into(), "Building".into());
        assert!(lib.save_entry(change).is_err());
    }
    statuses
        .labels
        .insert("in_progress".into(), "Building".into());
    let saved = lib.save_entry(statuses)?;
    assert_eq!(saved.fields, ["planned", "in_progress"]);
    assert_eq!(saved.labels["in_progress"], "Building");
    Ok(())
}

#[test]
fn blank_bulk_measurement_never_clears_or_relabels_an_existing_number() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let (_, mut p) = empty_measurement(&mut lib)?;
    p.values.insert("Voltage".into(), "543".into());
    let saved = lib.save_card(p)?;
    let csv = "name,slug,category_slug,spec:Voltage,spec_unit:Voltage\nChip,chip,lab,,mV\n";
    let preview = lib.import_csv(Scope::Products, csv, None)?;
    lib.import_csv(Scope::Products, csv, Some(&preview.token))?;
    let current = lib.card(saved.id)?;
    assert_eq!(current.values, saved.values);
    assert_eq!(current.revision, saved.revision);
    assert!(
        lib.import_csv(Scope::Products, &csv.replace(",mV", ",V"), None)
            .is_err()
    );
    assert_eq!(lib.card(saved.id)?.units, saved.units);
    Ok(())
}

#[test]
fn import_checks_line_rules_even_when_the_stock_totals_match() -> Result<()> {
    for kind in ["project", "purchase"] {
        let root = tempfile::tempdir()?;
        let out = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let p = lib.save_card(card())?;
        let mut row=lib.save_entry(serde_json::from_value(json!({"kind":kind,"id":-1,"revision":0,"name":"Test","status":"ordered","lines":[{"component":p.id,"quantity":4,"currency":"UAH","rate":10000}]}))?)?;
        if kind == "purchase" {
            row.lines[0].amount = -1;
        } else {
            row.lines[0].quantity = 2;
            row.lines.push(row.lines[0].clone());
        }
        lib.db.execute(
            "UPDATE entries SET document=? WHERE id=?",
            rusqlite::params![serde_json::to_string(&row)?, row.id],
        )?;
        assert!(lib.stage_replica(&lib.replica()?).is_err());
        assert!(lib.archive(out.path()).is_err());
    }
    Ok(())
}

#[test]
fn csv_warns_before_importing_a_shared_article() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    category(&mut lib)?;
    let text = "name,slug,category_slug,article\nProbe,p,lab,AB\nBoard,b,lab,ab";
    let check = lib.import_csv(Scope::Products, text, None)?;
    assert_eq!(check.rows[1]["duplicateArticle"], "ab");
    assert!(lib.cards()?.is_empty());
    assert!(
        lib.import_csv(
            Scope::Products,
            &text.replace("Board", "Other"),
            Some(&check.token)
        )
        .is_err()
    );
    lib.import_csv(Scope::Products, text, Some(&check.token))?;
    assert_eq!(lib.cards()?.len(), 2);
    let repeat = lib.import_csv(Scope::Products, text, None)?;
    assert!(
        repeat
            .rows
            .iter()
            .all(|row| row.get("duplicateArticle").is_none())
    );
    Ok(())
}
