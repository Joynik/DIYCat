use super::*;
use clap::{Parser, Subcommand};

use std::io::Read;
#[derive(Parser)]
#[command(
    name = "diycat",
    version,
    about = "DIYCat local catalog. JSON output. Run without arguments for the desktop."
)]
struct Args {
    #[command(subcommand)]
    command: Command,
}
#[derive(Subcommand)]
enum Command {
    /// Preview mapped Django Purchase rows. Apply only with the returned token.
    LegacyPurchases {
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Search names, models, makers and article numbers
    Search {
        #[arg(default_value = "")]
        query: String,
    },
    /// Get current component and revision
    Get { id: i64 },
    /// List local categories and their fields
    Categories,
    /// Show field types, units, defaults and choices for each category
    Schema,
    /// Inspect previous versions
    History { id: i64 },
    /// Create from JSON on stdin or --file
    Create {
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        dry_run: bool,
    },
    /// Patch from JSON on stdin or --file. Include revision
    Update {
        id: i64,
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        dry_run: bool,
    },
    /// Reapply an earlier version as a new revision
    Restore {
        id: i64,
        version: i64,
        #[arg(long)]
        revision: i64,
        #[arg(long)]
        dry_run: bool,
    },
}
fn input(file: Option<PathBuf>) -> Result<Value> {
    let mut data = String::new();
    match file {
        Some(path) => data = std::fs::read_to_string(path)?,
        None => {
            std::io::stdin().read_to_string(&mut data)?;
        }
    }
    Ok(serde_json::from_str(&data)?)
}
fn schema(lib: &Library) -> Result<Value> {
    let mut fields = json!(lib.category_fields()?);
    for part in lib.cards()? {
        let keys = fields
            .as_object_mut()
            .ok_or("Invalid schema")?
            .entry(part.category)
            .or_insert_with(|| json!([]))
            .as_array_mut()
            .ok_or("Invalid fields")?;
        for key in part.values.keys() {
            if !keys.iter().any(|v| v == key) {
                keys.push(json!(key));
            }
        }
    }
    Ok(fields)
}
fn write(
    lib: &mut Library,
    id: Option<i64>,
    patch: Value,
    dry: bool,
    restore: Option<i64>,
) -> Result<Value> {
    let parts = lib.cards()?;
    let base = match id {
        Some(id) => parts
            .iter()
            .find(|p| p.id == id)
            .ok_or("Unknown component")?
            .clone(),
        None => Part {
            id: -1,
            active: true,
            status: lib.default_component_status()?,
            ..Default::default()
        },
    };
    let fields = patch.as_object().ok_or("Expected a JSON object")?;
    if id.is_some() && patch["revision"].as_i64() != Some(base.revision) {
        return Err("Revision conflict. Read the current card.".into());
    }
    let mut doc = json!(base);
    for (key, value) in fields {
        if key == "revision" && id.is_some() {
            continue;
        }
        if matches!(
            key.as_str(),
            "id" | "createdAt" | "updatedAt" | "stock" | "revision" | "photos" | "slug"
        ) || doc.get(key).is_none()
        {
            return Err(format!("Unknown or protected field: {key}").into());
        }
        doc[key] = value.clone();
    }
    let mut part: Part = serde_json::from_value(doc)?;
    if let Some(version) = restore {
        part = lib
            .history(base.id)?
            .into_iter()
            .find(|p| p.revision == version)
            .ok_or("Unknown version")?;
        part.revision = base.revision;
        part.stock = base.stock;
    }
    part = lib.preview(part)?;
    let categories = schema(lib)?;
    let allowed = categories[&part.category]
        .as_array()
        .ok_or("Unknown category. Run categories.")?;
    if part.values.keys().any(|k| !allowed.iter().any(|v| v == k)) {
        return Err("Unknown category field".into());
    }
    if parts.iter().any(|p| {
        p.id != part.id
            && (p.name.to_lowercase() == part.name.to_lowercase()
                || (!part.article.is_empty() && p.article.eq_ignore_ascii_case(&part.article)))
    }) {
        return Err("Possible duplicate. Search the catalog first.".into());
    }
    if dry {
        return Ok(json!({"dryRun":true,"before":id.map(|_|base),"after":part}));
    }
    let saved = lib.save(part)?;
    Ok(json!({"id":saved.id,"revision":saved.revision}))
}
fn execute(file: &Path, command: Command) -> Result<Value> {
    let (id, patch, dry, restore) = match command {
        Command::LegacyPurchases {
            file: source,
            confirm,
        } => {
            let rows = input(source)?;
            let _guard = backup::lock(file)?;
            let (_, mut lib) = current(file)?.ok_or("Open a library in DIYCat first")?;
            return lib.legacy_purchases(rows, confirm.as_deref());
        }
        Command::Create { file, dry_run } => (None, input(file)?, dry_run, None),
        Command::Update { id, file, dry_run } => (Some(id), input(file)?, dry_run, None),
        Command::Restore {
            id,
            version,
            revision,
            dry_run,
        } => (
            Some(id),
            json!({"revision":revision}),
            dry_run,
            Some(version),
        ),
        cmd => {
            let (_, lib) = current(file)?.ok_or("Open a library in DIYCat first")?;
            return match cmd {
                Command::Categories => schema(&lib),
                Command::Schema => Ok(json!(lib.category_rules()?)),
                Command::History { id } => Ok(json!(lib.history(id)?)),
                Command::Get { id } => Ok(json!(
                    lib.cards()?
                        .into_iter()
                        .find(|p| p.id == id)
                        .ok_or("Unknown component")?
                )),
                Command::Search { query } => {
                    let q = query.to_lowercase();
                    Ok(json!(
                        lib.cards()?
                            .into_iter()
                            .filter(|p| [&p.name, &p.model, &p.article, &p.maker]
                                .iter()
                                .any(|s| s.to_lowercase().contains(&q)))
                            .collect::<Vec<_>>()
                    ))
                }
                _ => unreachable!(),
            };
        }
    };
    let _guard = backup::lock(file)?;
    let (_, mut lib) = current(file)?.ok_or("Open a library in DIYCat first")?;
    write(&mut lib, id, patch, dry, restore)
}
pub fn start() {
    let command = Args::parse().command;
    let result = std::env::home_dir()
        .ok_or_else(|| "Home unavailable".into())
        .and_then(|dir| execute(&dir.join(".config/diycat/diycat.toml"), command));
    match result {
        Ok(value) => println!("{value}"),
        Err(e) => {
            eprintln!("{}", json!({"error":e.to_string()}));
            std::process::exit(1)
        }
    }
}
#[test]
fn preview_conflict_duplicate_and_undo() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut lib = Library::create(tmp.path())?;
    let doc = json!({"name":"BME280","category":"Sensors"});
    assert_eq!(schema(&lib)?, json!({}));
    assert!(write(&mut lib, None, doc.clone(), true, None).is_err());
    lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"name":"Sensors","kind":"category","fields":["Local field"],"rules":{"Local field":{"kind":"number","units":["V"],"initial":"5"}}}),
    )?)?;
    assert_eq!(schema(&lib)?, json!({"Sensors":["Local field"]}));
    let preview = write(&mut lib, None, doc.clone(), true, None)?;
    assert_eq!(preview["after"]["values"]["Local field"], "5");
    assert_eq!(preview["after"]["units"]["Local field"], "V");
    let mut invalid = doc.clone();
    invalid["units"] = json!({"Local field":"A"});
    assert!(write(&mut lib, None, invalid, true, None).is_err());
    assert!(lib.cards()?.is_empty());
    write(&mut lib, None, doc.clone(), false, None)?;
    assert!(write(&mut lib, None, doc, false, None).is_err());
    let change = json!({"revision":1,"name":"Updated"});
    write(&mut lib, Some(1), change.clone(), false, None)?;
    assert!(write(&mut lib, Some(1), change, false, None).is_err());
    write(&mut lib, Some(1), json!({"revision":2}), false, Some(1))?;
    assert_eq!(lib.cards()?[0].name, "BME280");
    assert_eq!(lib.history(1)?.len(), 3);
    Ok(())
}
