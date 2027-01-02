use super::*;
const CATS: &str = "name,slug,parent_slug,is_active\nLab,lab,,true\nBoards,boards,lab,так\n";
fn apply(lib: &mut Library, scope: Scope, text: &str) -> Result<()> {
    let preview = lib.import_csv(scope, text, None)?;
    lib.import_csv(scope, text, Some(&preview.token))?;
    Ok(())
}
#[test]
fn legacy_categories_preview_rollback_and_conflict() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let draft = lib.import_csv(Scope::Categories, CATS, None)?;
    assert_eq!(draft.rows.len(), 2);
    assert!(lib.entries()?.is_empty());
    assert!(
        lib.import_csv(
            Scope::Categories,
            &CATS.replace("boards,lab", "boards,missing"),
            None
        )
        .is_err()
    );
    assert!(lib.entries()?.is_empty());
    apply(&mut lib, Scope::Categories, CATS)?;
    let entries = lib.entries()?;
    assert_eq!(entries[0].parent, Some(entries[1].id));
    assert!(
        lib.import_csv(Scope::Categories, CATS, Some(&draft.token))
            .is_err()
    );
    assert!(
        lib.import_csv(
            Scope::Categories,
            "name,slug,parent_slug\nLab,lab,boards",
            None
        )
        .is_err()
    );
    Ok(())
}
#[test]
fn csv_keeps_identical_leaf_names_in_separate_branches() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    apply(
        &mut lib,
        Scope::Categories,
        "name,slug,parent_slug\nA,a,\nB,b,\nSame,left,a\nSame,right,b\n",
    )?;
    apply(
        &mut lib,
        Scope::Products,
        "name,slug,category_slug\nOne,one,left\nTwo,two,right\n",
    )?;
    let target = tempfile::tempdir()?;
    let mut other = Library::create(target.path())?;
    for scope in [Scope::Categories, Scope::Products] {
        apply(&mut other, scope, &lib.export_csv(scope)?.csv.unwrap())?;
    }
    let rows = other.entries()?;
    let cards = other.cards()?;
    assert_eq!(cards.len(), 2);
    for card in cards {
        let row = rows
            .iter()
            .find(|e| e.category_key() == &card.category)
            .unwrap();
        assert_eq!(row.slug, if card.name == "One" { "left" } else { "right" });
    }
    Ok(())
}
#[test]
fn csv_roundtrip_preserves_individual_signs_and_display_rules() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    lib.save_entry(serde_json::from_value(json!({
          "kind":"category","name":"C","id":-1,"revision":0,"fields":["N"],
          "rules":{"N":{"kind":"number","allowSignBefore":true,"allowSignAfter":true,"showNoWhenEmpty":true}}
        }))?)?;
    lib.save_card(Part {
        id: -1,
        name: "Example".into(),
        category: "C".into(),
        values: BTreeMap::from([("N".into(), "12".into())]),
        sign_before: BTreeMap::from([("N".into(), "+".into())]),
        sign_after: BTreeMap::from([("N".into(), "%".into())]),
        ..Default::default()
    })?;
    let target = tempfile::tempdir()?;
    let mut other = Library::create(target.path())?;
    for scope in [Scope::Categories, Scope::Products] {
        apply(&mut other, scope, &lib.export_csv(scope)?.csv.unwrap())?;
    }
    let row = other.cards()?.pop().unwrap();
    assert_eq!(row.sign_before["N"], "+");
    assert_eq!(row.sign_after["N"], "%");
    assert_eq!(row.values["N"], "12");
    assert_eq!(other.category_rules()?, lib.category_rules()?);
    Ok(())
}
#[test]
fn legacy_product_and_card_preserve_local_fields() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    apply(&mut lib, Scope::Categories, CATS)?;
    let mut e = lib.entries()?.pop().unwrap();
    e.fields = vec!["Modes".into(), "Voltage".into()];
    e.rules = serde_json::from_value(
        json!({"Modes":{"kind":"checkbox","options":["A","B"]},"Voltage":{"kind":"number","units":["V","mV"]}}),
    )?;
    lib.save_entry(e)?;
    let csv = "\u{feff}name,slug,category_slug,spec:Modes,spec:Voltage,spec_unit:Voltage,notes,is_active\r\nНазвание,Слаг,,,,,,\r\n,,,A; B,,V,,\r\n\"Board, A\",a,boards,A; B,3,mV,\"first\nsecond\",да\r\n";
    apply(&mut lib, Scope::Products, csv)?;
    let p = lib.cards()?.pop().unwrap();
    assert_eq!(p.values["Modes"], r#"["A","B"]"#);
    assert_eq!(p.units["Voltage"], "mV");
    assert_eq!(p.notes, "first\nsecond");
    let card = lib.export_csv(Scope::Card(p.id))?.csv.unwrap();
    assert!(card.contains("Название,Слаг"));
    assert!(card.contains("A; B"));
    assert!(card.contains("V; mV"));
    assert_eq!(read(&card)?.len(), 1);
    assert!(lib.import_csv(Scope::Card(p.id + 1), &card, None).is_err());
    apply(&mut lib, Scope::Card(p.id), &card)?;
    assert_eq!(lib.history(p.id)?.len(), 1);
    let edit = "name,slug,is_active,spec:Voltage,spec_unit:Voltage\nUpdated,a,false,4,V";
    let preview = lib.import_csv(Scope::Card(p.id), edit, None)?;
    assert_eq!(lib.cards()?[0].name, "Board, A");
    let saved = lib.save_card(Part {
        favorite: true,
        ..p
    })?;
    assert!(
        lib.import_csv(Scope::Card(saved.id), edit, Some(&preview.token))
            .is_err()
    );
    apply(&mut lib, Scope::Card(saved.id), edit)?;
    let edited = &lib.cards()?[0];
    assert!(edited.favorite && edited.active);
    assert_eq!(edited.name, "Updated");
    assert_eq!(edited.values["Voltage"], "4");
    assert_eq!(edited.units["Voltage"], "V");
    assert_eq!(edited.values["Modes"], r#"["A","B"]"#);
    Ok(())
}
#[test]
fn reject_bad_batches_without_partial_changes() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    apply(&mut lib, Scope::Categories, CATS)?;
    for csv in [
        "name,name,category_slug\nA,A,boards",
        "name,category_slug\nA,lab\nA,boards",
        "name,category_slug,width_mm\nA,boards,2\nB,lab,-5",
        "name,category_slug,slug\nA,boards,a\nB,lab,a",
        "name,category_slug,spec:X\nA,boards,5",
        "name,category_slug\nA,missing",
        "name,category_slug\nA,boards,other",
    ] {
        assert!(lib.import_csv(Scope::Products, csv, None).is_err(), "{csv}");
        assert!(lib.cards()?.is_empty());
    }
    Ok(())
}
#[test]
fn export_and_import_into_clean_library() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"category","name":"Деталі","fields":["Test"],"rules":{"Test":{"kind":"number"}}}))?)?;
    lib.save_card(Part {
        id: -1,
        name: "=1+1".into(),
        category: "Деталі".into(),
        interfaces: vec!["I2C".into()],
        values: BTreeMap::from([("Test".into(), "42".into())]),
        ..Default::default()
    })?;
    let categories = lib.export_csv(Scope::Categories)?.csv.unwrap();
    let products = lib.export_csv(Scope::Products)?.csv.unwrap();
    assert!(products.starts_with('\u{feff}'));
    assert!(products.contains("'=1+1"));
    apply(&mut lib, Scope::Products, &products)?;
    assert_eq!(lib.history(1)?.len(), 1);
    assert!(read("name,slug\nA,\"unfinished").is_err());
    let other = tempfile::tempdir()?;
    let mut dest = Library::create(other.path())?;
    apply(&mut dest, Scope::Categories, &categories)?;
    apply(&mut dest, Scope::Products, &products)?;
    let p = &dest.cards()?[0];
    assert_eq!(p.name, "=1+1");
    assert_eq!(p.interfaces, ["I2C"]);
    assert_eq!(p.values["Test"], "42");
    apply(&mut dest, Scope::Products, &products)?;
    assert_eq!(dest.history(p.id)?.len(), 1);
    Ok(())
}

#[test]
fn full_file_updates_only_selected_slug_and_rejects_ambiguity() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut l = Library::create(tmp.path())?;
    apply(&mut l, Scope::Categories, CATS)?;
    apply(
        &mut l,
        Scope::Products,
        "name,slug,category_slug\nZ,z,boards\nA,a,lab",
    )?;
    let id = l.cards()?[0].id;
    let scope = Scope::Card(id);
    let csv = "name,slug\nChanged,a\nOther,z";
    assert_eq!(l.import_csv(scope, csv, None)?.rows.len(), 1);
    assert!(
        l.import_csv(scope, "name,slug\nOther,z\nOther2,z", None)
            .is_err()
    );
    assert!(
        l.import_csv(scope, "name,slug\nFirst,a\nSecond,a", None)
            .is_err()
    );
    apply(&mut l, scope, csv)?;
    assert_eq!(l.cards()?[1].name, "Z");
    assert_eq!(l.cards()?[0].name, "Changed");
    apply(&mut l, Scope::Categories, "name,slug\nWorkshop,lab")?;
    assert_eq!(l.cards()?[0].category, "Workshop");
    apply(
        &mut l,
        Scope::Products,
        "name,slug,category_slug\nChanged,a,boards",
    )?;
    assert_eq!(l.cards()?[0].category, "Boards");
    Ok(())
}
#[test]
fn csv_tree_and_human_readable_choices_round_trip() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut l = Library::create(tmp.path())?;
    apply(
        &mut l,
        Scope::Categories,
        "name,slug,parent_slug\nZ,z,\nLab,lab,\nBoards,boards,lab",
    )?;
    let mut cat = l.entries()?.remove(1);
    cat.fields = vec!["Modes".into()];
    cat.rules =
        serde_json::from_value(json!({"Modes":{"kind":"checkbox","options":["A","B","A;B"]}}))?;
    l.save_entry(cat)?;
    let rows = read(&l.export_csv(Scope::Categories)?.csv.unwrap())?;
    assert_eq!(rows[1].1["name"], "Boards");
    apply(
        &mut l,
        Scope::Products,
        "name,slug,category_slug,spec:Modes\nAlpha,a,lab,A; B\nZulu,z,lab,\"[\"\"A;B\"\"]\"",
    )?;
    let file = l.export_csv(Scope::Products)?.csv.unwrap();
    let r = read(&file)?;
    assert_eq!(r[0].1["spec:Modes"], "A; B");
    assert_eq!(r[1].1["spec:Modes"], r#"["A;B"]"#);
    let before = l.revision()?;
    apply(&mut l, Scope::Products, &file)?;
    assert_eq!(before, l.revision()?);
    Ok(())
}
#[test]
fn new_inherited_defaults_stay_with_existing_cards() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut l = Library::create(tmp.path())?;
    apply(&mut l, Scope::Categories, CATS)?;
    apply(
        &mut l,
        Scope::Products,
        "name,slug,category_slug\nTest,t,boards",
    )?;
    let mut cat = l.entries()?.pop().unwrap();
    cat.fields = vec!["V".into()];
    cat.rules = serde_json::from_value(json!({"V":{"kind":"number","initial":"3","units":["V"]}}))?;
    let mut cat = l.save_entry(cat)?;
    cat.rules = serde_json::from_value(json!({"V":{"kind":"number","initial":"5","units":["V"]}}))?;
    l.save_entry(cat)?;
    let card = l.cards()?.remove(0);
    assert_eq!(card.values.get("V").map(String::as_str), Some("3"));
    assert_eq!(card.units["V"], "V");
    assert_eq!(l.history(card.id)?.len(), 2);
    Ok(())
}

#[test]
fn product_csv_move_requires_same_field_owner() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    apply(&mut lib, Scope::Categories, CATS)?;
    apply(&mut lib, Scope::Categories, "name,slug\nParts,parts")?;
    for mut c in lib.entries()?.into_iter().filter(|e| e.parent.is_none()) {
        c.fields = vec!["Mode".into()];
        lib.save_entry(c)?;
    }
    apply(
        &mut lib,
        Scope::Products,
        "name,slug,category_slug,spec:Mode\nTest,t,boards,fast",
    )?;
    let change = "name,slug,category_slug\nTest,t,parts";
    assert!(lib.import_csv(Scope::Products, change, None).is_err());
    apply(
        &mut lib,
        Scope::Products,
        "name,slug,category_slug\nTest,t,lab",
    )?;
    assert_eq!(lib.cards()?[0].values["Mode"], "fast");
    Ok(())
}

#[test]
fn single_card_replacement_requires_its_own_preview_and_preserves_other_data() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"category","name":"Lab","fields":["Voltage","Mode"],"rules":{"Voltage":{"kind":"number","allowSignBefore":true,"units":["V","mV"],"initial":"10"}}}))?)?;
    let part = lib.save_card(Part {
        id: -1,
        category: "Lab".into(),
        name: "Kit".into(),
        slug: "kit".into(),
        notes: "Protected".into(),
        values: BTreeMap::from([
            ("Voltage".into(), "7".into()),
            ("Mode".into(), "low".into()),
        ]),
        sign_before: BTreeMap::from([("Voltage".into(), "≤".into())]),
        units: BTreeMap::from([("Voltage".into(), "mV".into())]),
        ..Default::default()
    })?;
    let partial = Scope::Card(part.id);
    let csv = "name,slug,spec:Mode\nKit,kit,high";
    apply(&mut lib, partial, csv)?;
    let current = &lib.cards()?[0];
    assert_eq!(current.values["Voltage"], "7");
    assert_eq!(current.units["Voltage"], "mV");
    assert_eq!(current.sign_before["Voltage"], "≤");
    let replace: Scope = serde_json::from_value(json!({"replace":part.id}))?;
    let keep = lib.import_csv(partial, csv, None)?;
    assert!(lib.import_csv(replace, csv, Some(&keep.token)).is_err());
    let preview = lib.import_csv(replace, csv, None)?;
    assert!(
        preview.rows[0]["values"]["values"]
            .as_str()
            .unwrap()
            .contains("Voltage")
    );
    assert_eq!(lib.cards()?[0].revision, current.revision);
    assert!(lib.import_csv(partial, csv, Some(&preview.token)).is_err());
    lib.import_csv(replace, csv, Some(&preview.token))?;
    let result = &lib.cards()?[0];
    assert_eq!(result.values["Voltage"], "");
    assert_eq!(result.values["Mode"], "high");
    assert!(result.units.is_empty() && result.sign_before.is_empty());
    assert_eq!(result.notes, "Protected");
    assert_eq!(result.revision, current.revision + 1);
    assert!(lib.import_csv(replace, csv, Some(&preview.token)).is_err());
    Ok(())
}

#[test]
fn single_card_omitted_unit_keeps_the_original_scale() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"category","name":"Lab","fields":["Width"],"rules":{"Width":{"kind":"number","units":["m","mm"]}}}))?)?;
    let part = lib.save_card(Part {
        id: -1,
        category: "Lab".into(),
        name: "Probe".into(),
        slug: "probe".into(),
        values: BTreeMap::from([("Width".into(), "2".into())]),
        units: BTreeMap::from([("Width".into(), "mm".into())]),
        ..Default::default()
    })?;
    apply(
        &mut lib,
        Scope::Card(part.id),
        "name,slug,spec:Width\nProbe,probe,3",
    )?;
    assert_eq!(lib.cards()?[0].units["Width"], "mm");
    Ok(())
}
