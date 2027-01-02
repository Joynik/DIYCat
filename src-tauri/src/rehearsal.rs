//! Offline migration rehearsal. All inputs and destinations are disposable test fixtures.
use super::{Library, Part, Result, Settings, json};
use diycat_core::{Entry, Kind, archive};
use std::collections::BTreeMap;
use std::path::Path;

const COVER: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4HiEGAAMfATYRArJ4AAAAAElFTkSuQmCC";
const BACK: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPgadkIAAHhAUI36P9qAAAAAElFTkSuQmCC";

// Source keys are scoped by Django model. The same integer can identify unrelated rows.
#[derive(Default)]
struct Mapping(BTreeMap<(&'static str, i64), i64>);
impl Mapping {
    fn add(&mut self, model: &'static str, pk: i64, id: i64) -> Result<()> {
        if pk <= 0 || self.0.contains_key(&(model, pk)) {
            return Err(format!("Duplicate or invalid {model} key {pk}").into());
        }
        self.0.insert((model, pk), id);
        Ok(())
    }
    fn resolve(&self, model: &'static str, pk: i64) -> Result<i64> {
        self.0
            .get(&(model, pk))
            .copied()
            .ok_or_else(|| format!("Missing {model} key {pk}").into())
    }
}

struct Fixture {
    products: [(i64, &'static str, &'static str); 2],
    project_component: i64,
    foreign_rate: Option<i64>,
    expense: i64,
    back: &'static str,
}
impl Default for Fixture {
    fn default() -> Self {
        Self {
            products: [(42, "Probe", "P-42"), (7, "Board", "B-07")],
            project_component: 7,
            foreign_rate: None,
            expense: 2,
            back: BACK,
        }
    }
}

fn entry(kind: &str, name: &str, fields: serde_json::Value) -> Result<Entry> {
    let mut doc = json!({"id":-1,"revision":0,"kind":kind,"name":name});
    doc.as_object_mut()
        .unwrap()
        .extend(fields.as_object().unwrap().clone());
    Ok(serde_json::from_value(doc)?)
}
fn receipts(ids: &Mapping) -> Result<serde_json::Value> {
    Ok(
        json!([{"sourceId":7,"component":ids.resolve("Product",7)?,"quantity":5,
        "priceMinor":1235,"purchasedAt":"2024-02-29","storeUrl":"https://example.org/board"}]),
    )
}

struct Stage {
    // Dropping this private directory rolls back even a failure late in the import.
    directory: tempfile::TempDir,
    ids: Mapping,
    warnings: Vec<&'static str>,
}
fn stage(parent: &Path, src: &Fixture) -> Result<Stage> {
    let directory = tempfile::tempdir_in(parent)?;
    let root = directory.path().join("catalog");
    std::fs::create_dir(&root)?;
    let mut lib = Library::create(&root)?;
    let mut ids = Mapping::default();
    stage_definitions(&mut lib, &mut ids)?;
    stage_products(&mut lib, &mut ids, src)?;
    let warnings = stage_ledger(&mut lib, &mut ids, src)?;
    stage_profile(directory.path())?;
    Ok(Stage {
        directory,
        ids,
        warnings,
    })
}

fn stage_definitions(lib: &mut Library, ids: &mut Mapping) -> Result<()> {
    for (list, values) in [
        ("locations", json!({"fields":["A-03","Shelf"]})),
        ("groups", json!({"fields":["Lab"]})),
        ("stores", json!({"fields":["Shop"]})),
        ("carriers", json!({"fields":["Post"]})),
        (
            "purchases",
            json!({"fields":["ordered","delivered"],"defaultValue":"ordered",
             "receipts":["delivered"],"labels":{"delivered":"Arrived"},"colors":{"delivered":"#20845A"}}),
        ),
        (
            "organizers",
            json!({"organizers":[{"name":"Desk","rows":1,"columns":3,"bins":["","","A-03"]}]}),
        ),
    ] {
        lib.save_entry(entry("reference", list, values)?)?;
    }
    let parent = lib.save_entry(entry(
        "category",
        "Lab",
        json!({"slug":"lab",
        "fields":["Voltage","Package"],"rules":{"Voltage":{"kind":"number","units":["V","mV"],
        "initial":"5","allowSignBefore":true,"showSigns":true},
        "Package":{"kind":"radio","restrictChoices":true,"options":["SMD","DIP"],"initial":"DIP"}}}),
    )?)?;
    ids.add("Category", 7, parent.id)?;
    for (pk, slug) in [(91, "modules"), (95, "parts")] {
        let node = lib.save_entry(entry(
            "category",
            slug,
            json!({"slug":slug,"parent":ids.resolve("Category",7)?}),
        )?)?;
        ids.add("Category", pk, node.id)?;
    }
    let revisions: Vec<_> = lib
        .entries()?
        .iter()
        .filter(|e| e.kind == Kind::Category)
        .map(|e| (e.id, e.revision))
        .collect();
    let siblings = [ids.resolve("Category", 95)?, ids.resolve("Category", 91)?];
    lib.move_category(siblings[0], Some(parent.id), &siblings, &revisions)?;
    Ok(())
}

fn stage_products(lib: &mut Library, ids: &mut Mapping, src: &Fixture) -> Result<()> {
    for (pk, name, article) in src.products {
        if ids.0.contains_key(&("Product", pk)) {
            return Err(format!("Duplicate Product key {pk}").into());
        }
        let node = ids.resolve("Category", if pk == 7 { 91 } else { 95 })?;
        let category = lib
            .entries()?
            .into_iter()
            .find(|e| e.id == node)
            .ok_or("Missing category")?;
        let mut part = Part {
            id: -1,
            active: true,
            status: "Standard".into(),
            name: name.into(),
            article: article.into(),
            slug: format!("item-{pk}"),
            category: category.category_key().clone(),
            location: "Shelf".into(),
            ..Part::default()
        };
        if pk == 7 {
            part.location = "A-03".into();
            part.photos = vec![COVER.into(), src.back.into()];
            part.values.insert("Voltage".into(), "3300".into());
            part.units.insert("Voltage".into(), "mV".into());
            part.sign_before.insert("Voltage".into(), "≤".into());
        }
        ids.add("Product", pk, lib.save_card(part)?.id)?;
    }
    Ok(())
}

fn stage_ledger(lib: &mut Library, ids: &mut Mapping, src: &Fixture) -> Result<Vec<&'static str>> {
    let mut warnings = vec![];
    let board = ids.resolve("Product", src.project_component)?;
    let probe = ids.resolve("Product", 42)?;
    let project = lib.save_entry(entry(
        "project",
        "Monitor",
        json!({"group":"Lab","slug":"monitor",
        "status":"planned","photos":[BACK],"lines":[{"component":board,"quantity":12}]}),
    )?)?;
    ids.add("Project", 7, project.id)?;
    let batch = receipts(ids)?;
    let before = lib.revision()?;
    let preview = lib.legacy_purchases(batch.clone(), None)?;
    assert_eq!(preview, lib.legacy_purchases(batch.clone(), None)?);
    assert_eq!(preview["balances"][0]["after"], 5);
    assert_eq!(preview["receipts"][0]["sourceId"], 7);
    assert_eq!(before, lib.revision()?);
    assert!(lib.cards()?.iter().all(|p| p.stock == 0));
    lib.legacy_purchases(batch, preview["token"].as_str())?;
    if src.foreign_rate.is_none() {
        warnings.push("ProcurementItem 88: missing historical rate, actual UAH preserved");
    }
    let lines = json!([
        {"lineId":"item-88","component":board,"quantity":6,"currency":"USD","amount":125,
            "rate":src.foreign_rate.unwrap_or(0),"paid":5100,"seller":"Example","delivery":"Post",
            "tracking":"TEST-88","url":"https://example.org/synthetic"},
        {"lineId":"item-89","component":probe,"quantity":3,"currency":"UAH","amount":2500,"rate":10000}
    ]);
    for (pk, status) in [(501, "delivered"), (502, "ordered")] {
        let order = lib.save_entry(entry(
            "purchase",
            &format!("Order {pk}"),
            json!({
                "number":pk.to_string(),"date":"2025-02-01","group":"Shop","status":status,
                "lines":if pk==501{lines.clone()}else{json!([{"component":board,"quantity":25,
                "currency":"UAH","amount":1100,"rate":10000,"lineId":"item-90"}])}
            }),
        )?)?;
        ids.add("Procurement", pk, order.id)?;
    }
    let expense = lib.save_entry(entry(
        "expense",
        "Build",
        json!({
            "project":ids.resolve("Project",7)?,
            "date":"2025-03-05",
            "lines":[{"component":board,"quantity":src.expense},{"component":probe,"quantity":1}]
        }),
    )?)?;
    ids.add("ProjectExpense", 502, expense.id)?;
    let notes = lib.save_notes(vec![
        entry("note", "Second", json!({"notes":"β"}))?,
        entry("note", "First", json!({"notes":"α"}))?,
    ])?;
    lib.reorder_notes(&[
        (notes[1].id, notes[1].revision),
        (notes[0].id, notes[0].revision),
    ])?;
    Ok(warnings)
}

fn stage_profile(directory: &Path) -> Result<()> {
    let prefs = directory.join("profile/settings.toml");
    let ui = serde_json::from_value(json!({"lang":"uk","dark":true}))?;
    Settings::update(&prefs, |s| s.interface = ui)?;
    let restored = Settings::read(&prefs)?;
    assert!(restored.library.is_none());
    let ui = serde_json::to_value(restored.interface)?;
    assert_eq!(ui["lang"], "uk");
    assert_eq!(ui["dark"], true);
    assert!(ui.get("avatar").is_none());
    Ok(())
}

fn reconcile(lib: &mut Library, ids: &Mapping) -> Result<()> {
    let cards = lib.cards()?;
    let rows = lib.entries()?;
    assert_eq!((cards.len(), rows.len()), (2, 16));
    let card = |id| cards.iter().find(|p| p.id == id).unwrap();
    let by_id = |id| rows.iter().find(|e| e.id == id).unwrap();
    let by_name = |name: &str| rows.iter().find(|e| e.name == name).unwrap();
    let board = card(ids.resolve("Product", 7)?);
    let probe = card(ids.resolve("Product", 42)?);
    assert_eq!(
        (&*board.slug, &*board.article, &*board.location),
        ("item-7", "B-07", "A-03")
    );
    assert_eq!(
        (&*probe.slug, &*probe.article, &*probe.location),
        ("item-42", "P-42", "Shelf")
    );
    let parent = by_id(ids.resolve("Category", 7)?);
    for (pk, part, rank) in [(91, board, 2), (95, probe, 1)] {
        let child = by_id(ids.resolve("Category", pk)?);
        assert_eq!(
            (child.parent, child.category_order),
            (Some(parent.id), rank)
        );
        assert_eq!(&part.category, child.category_key());
    }
    assert_eq!(board.values["Voltage"], "3300");
    assert_eq!(board.units["Voltage"], "mV");
    assert_eq!(board.sign_before["Voltage"], "≤");
    assert_eq!(probe.values["Voltage"], "5");
    assert_eq!(probe.values["Package"], "DIP");
    assert_eq!(
        serde_json::to_value(parent)?["rules"]["Package"]["options"],
        json!(["SMD", "DIP"])
    );
    assert_eq!(by_name("locations").fields, ["A-03", "Shelf"]);
    assert_eq!(
        serde_json::to_value(by_name("organizers"))?["organizers"][0]["bins"][2],
        "A-03"
    );
    let states = by_name("purchases");
    assert_eq!(states.fields, ["ordered", "delivered"]);
    assert_eq!(states.default_value, "ordered");
    assert_eq!(states.receipts, ["delivered"]);
    assert_eq!(states.labels["delivered"], "Arrived");
    assert_eq!(states.colors["delivered"].to_lowercase(), "#20845a");
    let project = by_id(ids.resolve("Project", 7)?);
    assert_eq!((&*project.group, &*project.slug), ("Lab", "monitor"));
    assert_eq!(
        (project.lines[0].component, project.lines[0].quantity),
        (board.id, 12)
    );
    let expense = by_id(ids.resolve("ProjectExpense", 502)?);
    assert_eq!(
        (expense.project, &*expense.date),
        (Some(project.id), "2025-03-05")
    );
    let standalone = by_name("Purchase #7");
    assert_eq!(
        (
            &*standalone.date,
            standalone.lines[0].amount,
            standalone.lines[0].component
        ),
        ("2024-02-29", 1235, board.id)
    );
    assert_eq!(standalone.lines[0].url, "https://example.org/board");
    verify_orders(
        by_id(ids.resolve("Procurement", 501)?),
        by_id(ids.resolve("Procurement", 502)?),
        board.id,
    );
    assert_eq!((board.stock, probe.stock), (5 + 6 - 2, 3 - 1));
    let mut notes: Vec<_> = rows.iter().filter(|e| e.kind == Kind::Note).collect();
    notes.sort_by_key(|n| n.note_order);
    assert_eq!(
        notes.iter().map(|n| n.notes.as_str()).collect::<Vec<_>>(),
        ["α", "β"]
    );
    assert_eq!(lib.history(board.id)?.len(), 1);
    assert_eq!(board.photos.len(), 2);
    assert_eq!(project.photos, board.photos[1..]);
    let media = lib.inspect_media(None)?;
    assert_eq!(media.referenced, 2);
    assert!(media.unused.is_empty() && media.broken.is_empty());
    let before = lib.revision()?;
    assert!(lib.legacy_purchases(receipts(ids)?, None).is_err());
    assert_eq!(before, lib.revision()?);
    Ok(())
}

fn verify_orders(order: &Entry, pending: &Entry, board: i64) {
    assert_eq!(
        (&*order.group, &*order.date, &*order.status),
        ("Shop", "2025-02-01", "delivered")
    );
    let foreign = &order.lines[0];
    assert_eq!(
        (
            foreign.component,
            foreign.amount,
            &*foreign.currency,
            foreign.rate,
            foreign.paid
        ),
        (board, 125, "USD", 0, Some(5100))
    );
    assert_eq!(
        (&*foreign.tracking, &*foreign.delivery, &*foreign.seller),
        ("TEST-88", "Post", "Example")
    );
    assert_eq!(
        order
            .lines
            .iter()
            .map(|l| l.quantity * l.paid.unwrap_or(l.amount))
            .sum::<i64>(),
        38100
    );
    assert_eq!(
        (&*pending.status, pending.lines[0].quantity),
        ("ordered", 25)
    );
}

#[test]
fn migration_rehearsal() -> Result<()> {
    let parent = tempfile::tempdir()?;
    for run in 1..=2 {
        let s = stage(parent.path(), &Fixture::default())?;
        assert_eq!(s.warnings.len(), 1);
        let root = s.directory.path().join("catalog");
        assert!(Library::create(&root).is_err());
        let mut lib = Library::open(&root)?;
        reconcile(&mut lib, &s.ids)?;
        let target = tempfile::tempdir()?;
        let zip = lib.archive(target.path())?;
        let dest = tempfile::tempdir()?;
        let mut restored = Library::open(&archive::restore(&zip, dest.path())?)?;
        reconcile(&mut restored, &s.ids)?;
        println!(
            "Run {run}: 2 components, 16 entries, stock 9/2, received order 38100 UAH minor, 2 photos, restore verified. {}",
            s.warnings[0]
        );
    }
    assert_eq!(parent.path().read_dir()?.count(), 0);
    Ok(())
}

#[test]
fn rehearsal_failures_discard_staging() -> Result<()> {
    let parent = tempfile::tempdir()?;
    for (src, expected) in [
        (
            Fixture {
                expense: 12,
                ..Fixture::default()
            },
            "Insufficient stock",
        ),
        (
            Fixture {
                project_component: 999,
                ..Fixture::default()
            },
            "Missing Product key 999",
        ),
        (
            Fixture {
                products: [(7, "One", "A"), (7, "Two", "B")],
                ..Fixture::default()
            },
            "Duplicate Product key 7",
        ),
        (
            Fixture {
                back: "missing.webp",
                ..Fixture::default()
            },
            "Invalid image path",
        ),
    ] {
        let Err(err) = stage(parent.path(), &src) else {
            panic!("Invalid fixture passed")
        };
        assert_eq!(err.to_string(), expected);
        assert_eq!(parent.path().read_dir()?.count(), 0);
    }
    Ok(())
}

#[test]
fn rehearsal_detects_missing_and_damaged_media() -> Result<()> {
    let parent = tempfile::tempdir()?;
    let s = stage(parent.path(), &Fixture::default())?;
    let root = s.directory.path().join("catalog");
    let mut lib = Library::open(&root)?;
    let board = s.ids.resolve("Product", 7)?;
    let key = lib
        .cards()?
        .into_iter()
        .find(|p| p.id == board)
        .unwrap()
        .photos
        .remove(0);
    let photo = root.join("images").join(&key);
    let backup = s.directory.path().join("original");
    std::fs::rename(&photo, &backup)?;
    for damaged in [false, true] {
        if damaged {
            std::fs::write(&photo, b"corrupt")?;
        }
        assert_eq!(
            lib.inspect_media(None)?.broken.as_slice(),
            std::slice::from_ref(&key)
        );
        assert!(lib.archive(parent.path()).is_err());
    }
    std::fs::rename(backup, photo)?;
    reconcile(&mut lib, &s.ids)
}

#[test]
fn rehearsal_keeps_same_named_products_distinct_by_source_key() -> Result<()> {
    let parent = tempfile::tempdir()?;
    let s = stage(
        parent.path(),
        &Fixture {
            products: [(7, "Board", "B-07"), (42, "Board", "B-07")],
            foreign_rate: Some(408000),
            ..Fixture::default()
        },
    )?;
    assert!(s.warnings.is_empty());
    let lib = Library::open(&s.directory.path().join("catalog"))?;
    let cards = lib.cards()?;
    assert_eq!(cards.len(), 2);
    for (pk, stock) in [(7, 9), (42, 2)] {
        let id = s.ids.resolve("Product", pk)?;
        let part = cards.iter().find(|p| p.id == id).unwrap();
        assert_eq!(part.slug, format!("item-{pk}"));
        assert_eq!(
            (&*part.name, &*part.article, part.stock),
            ("Board", "B-07", stock)
        );
    }
    let order = s.ids.resolve("Procurement", 501)?;
    assert_eq!(
        lib.entries()?.iter().find(|e| e.id == order).unwrap().lines[0].rate,
        408000
    );
    Ok(())
}
