use super::*;
use diycat_core::Kind;
use std::collections::HashMap;

#[derive(Subcommand)]
pub(super) enum Projects {
    /// List project IDs, statuses and position counts
    List,
    /// Get the full project with attachment metadata
    Get { id: i64 },
    /// Compare the plan with current inventory, without reserving stock
    Components { id: i64 },
}
#[derive(Subcommand)]
pub(super) enum Stock {
    /// Filter balances by component, exact location or exclusive upper bound
    List {
        #[arg(long)]
        component: Option<i64>,
        #[arg(long)]
        location: Option<String>,
        #[arg(long,value_parser=clap::value_parser!(i64).range(0..))]
        below: Option<i64>,
    },
}

fn item(p: &Part) -> Value {
    json!({"id":p.id,"name":p.name,"article":p.article,"model":p.model,
        "category":p.category,"location":p.location,"active":p.active,"stock":p.stock})
}

pub(super) fn stock(lib: &Library, cmd: Stock) -> Result<Value> {
    let Stock::List {
        component,
        location,
        below,
    } = cmd;
    Ok(Value::Array(
        lib.cards()?
            .iter()
            .filter(|p| {
                component.is_none_or(|id| id == p.id)
                    && location.as_ref().is_none_or(|loc| loc == &p.location)
                    && below.is_none_or(|n| p.stock < n)
            })
            .map(item)
            .collect(),
    ))
}

pub(super) fn projects(lib: &Library, cmd: Projects) -> Result<Value> {
    let id = match cmd {
        Projects::List => {
            let projects = lib
                .entries()?
                .into_iter()
                .filter(|row| row.kind == Kind::Project);
            return Ok(Value::Array(
                projects
                    .map(|p| {
                        json!({"id":p.id,"name":p.name,"group":p.group,"status":p.status,
                "inactive":p.inactive,"revision":p.revision,"positions":p.lines.len()})
                    })
                    .collect(),
            ));
        }
        Projects::Get { id } => {
            let project = lib.record(id)?;
            if project.kind != Kind::Project {
                return Err("Unknown project".into());
            }
            return Ok(json!(project));
        }
        Projects::Components { id } => id,
    };
    let (_, cards, rows) = lib.snapshot()?;
    let project = rows
        .into_iter()
        .find(|row| row.id == id && row.kind == Kind::Project)
        .ok_or("Unknown project")?;
    let index: HashMap<_, _> = cards.iter().map(|p| (p.id, p)).collect();
    let mut result = Vec::with_capacity(project.lines.len());
    for line in project.lines {
        let part = index.get(&line.component).ok_or("Missing component")?;
        let mut row = item(part);
        row["required"] = json!(line.quantity);
        row["shortage"] = json!((line.quantity - part.stock).max(0));
        result.push(row);
    }
    Ok(Value::Array(result))
}

#[test]
fn cli_reports_are_scoped_and_read_only() -> Result<()> {
    let root = tempfile::tempdir()?;
    let dir = tempfile::tempdir()?;
    let prefs = dir.path().join("profile.toml");
    let mut lib = Library::create(root.path())?;
    let part = lib.save_card(Part {
        id: -1,
        name: "Board".into(),
        category: "Kit".into(),
        location: "Rack".into(),
        ..Part::default()
    })?;
    for (kind, qty) in [("project", 7), ("purchase", 3)] {
        lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":kind,"name":kind,"status":if kind=="project"{"planned"}else{"received"},"lines":[{"component":part.id,"quantity":qty,"currency":"UAH","rate":10000}]}))?)?;
    }
    connect(&prefs, root.path(), false)?;
    let revision = lib.revision()?;
    let run = |args: &str| execute(&prefs, Args::try_parse_from(args.split_whitespace())?);
    let list = run("app projects list")?;
    assert_eq!(list.as_array().unwrap().len(), 1);
    let id = &list[0]["id"];
    assert_eq!(run(&format!("app projects get {id}"))?["kind"], "project");
    let plan = run(&format!("app projects components {id}"))?;
    assert_eq!(plan[0]["required"], 7);
    assert_eq!(plan[0]["shortage"], 4);
    assert_eq!(
        run("app stock list --location Rack --below 4")?[0]["stock"],
        3
    );
    assert_eq!(run("app stock list --below 3")?, json!([]));
    assert_eq!(run("app stock list --component 999")?, json!([]));
    assert!(run("app projects get 999").is_err());
    assert_eq!(lib.revision()?, revision);
    Ok(())
}

#[test]
fn media_survive_cli_edits_and_restore_as_one_revision() -> Result<()> {
    let folder = tempfile::tempdir()?;
    let mut lib = Library::create(folder.path())?;
    lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"kind":"category","name":"Kit"}),
    )?)?;
    let mut data = json!(Part {
        id: -1,
        name: "Board".into(),
        category: "Kit".into(),
        ..Part::default()
    });
    data["documents"] = json!([{"name":"notes.txt","key":"data:;base64,SGVsbG8=","size":5}]);
    let original = lib.save_card(serde_json::from_value(data)?)?;
    for key in ["documents", "photos", "crops"] {
        let patch = json!({"revision":1,(key):[]});
        assert!(write(&mut lib, Some(original.id), patch, false, None, None).is_err());
    }
    write(
        &mut lib,
        Some(original.id),
        json!({"revision":1,"name":"New"}),
        false,
        None,
        None,
    )?;
    let mut current = lib.cards()?.remove(0);
    assert_eq!(json!(current.documents), json!(original.documents));
    current.documents.clear();
    lib.save_card(current)?;
    write(
        &mut lib,
        Some(original.id),
        json!({"revision":3}),
        false,
        Some(1),
        None,
    )?;
    let restored = lib.cards()?.remove(0);
    assert_eq!(restored.revision, 4);
    assert_eq!(json!(restored.documents), json!(original.documents));
    Ok(())
}
