use super::*;
use clap::{Parser, Subcommand};
mod documents;
mod libraries;
mod photos;
mod preferences;
mod records;
mod reports;

use std::io::{Read, Write};
#[derive(Parser)]
#[command(
    name = "diycat",
    version,
    about = "DIYCat local catalog. JSON output. Run without arguments for the desktop."
)]
struct Args {
    /// Use an existing absolute library folder for this command only. Overrides the CLI default.
    #[arg(long, global = true, value_name = "DIRECTORY")]
    library: Option<PathBuf>,
    #[command(subcommand)]
    command: Command,
}
#[derive(Subcommand)]
enum Command {
    /// Create an empty library in an unconfigured profile. Never switch an existing library.
    Init {
        #[arg(long)]
        directory: PathBuf,
        /// Initial interface preferences in JSON. Does not accept library or backup paths.
        #[arg(long)]
        profile: Option<PathBuf>,
    },
    /// Inspect, attach, detach and export documents on a component or project
    #[command(subcommand)]
    Documents(documents::Documents),
    /// Read or update interface and backup settings
    #[command(subcommand)]
    Settings(preferences::Preferences),
    /// Manage library folders, verify the current CLI target or set a default
    #[command(subcommand)]
    Libraries(libraries::Libraries),
    /// Inspect, edit and export component and project photos
    #[command(subcommand)]
    Photos(photos::Photos),
    /// List, create and edit records. Configure categories, fields and reference lists
    #[command(subcommand)]
    Records(records::Records),
    /// Inspect projects and compare planned quantities with stock
    #[command(subcommand)]
    Projects(reports::Projects),
    /// Inspect on-hand quantities without changing the library
    #[command(subcommand)]
    Stock(reports::Stock),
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
    /// Create from JSON on stdin or --file. Optional newId must exceed every issued ID.
    Create {
        #[arg(long)]
        file: Option<PathBuf>,
        #[command(flatten)]
        review: CardReview,
    },
    /// Patch from JSON on stdin or --file. Include revision
    Update {
        id: i64,
        #[arg(long)]
        file: Option<PathBuf>,
        #[command(flatten)]
        review: CardReview,
    },
    /// Reapply an earlier version as a new revision
    Restore {
        id: i64,
        version: i64,
        #[arg(long)]
        revision: i64,
        #[command(flatten)]
        review: CardReview,
    },
}
#[derive(clap::Args)]
struct CardReview {
    #[arg(long)]
    dry_run: bool,
    /// Accept matching article numbers using the token from a reviewed dry run.
    #[arg(long, conflicts_with = "dry_run", value_name = "TOKEN")]
    confirm_article: Option<String>,
}

fn review_token(request: impl serde::Serialize, confirm: Option<&str>) -> Result<String> {
    use sha2::{Digest, Sha256};
    let token: String = Sha256::digest(serde_json::to_vec(&request)?)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if confirm.is_some_and(|v| v != token) {
        return Err("Preview expired. Review again.".into());
    }
    Ok(token)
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
    schema_from_cards(lib, &lib.cards()?)
}
fn schema_from_cards(lib: &Library, parts: &[Part]) -> Result<Value> {
    let mut fields = json!(lib.category_fields()?);
    for part in parts {
        let keys = fields
            .as_object_mut()
            .ok_or("Invalid schema")?
            .entry(&part.category)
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
    confirm: Option<&str>,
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
    let new_id = if id.is_none() {
        patch
            .get("newId")
            .map(|v| v.as_i64().ok_or("Expected integer newId"))
            .transpose()?
    } else {
        None
    };
    let fields = patch.as_object().ok_or("Expected a JSON object")?;
    if id.is_some() && patch["revision"].as_i64() != Some(base.revision) {
        return Err("Revision conflict. Read the current card.".into());
    }
    let mut doc = json!(base);
    for (key, value) in fields {
        if (key == "revision" && id.is_some()) || (key == "newId" && new_id.is_some()) {
            continue;
        }
        if matches!(
            key.as_str(),
            "id" | "createdAt"
                | "updatedAt"
                | "stock"
                | "revision"
                | "photos"
                | "documents"
                | "crops"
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
    let categories = schema_from_cards(lib, &parts)?;
    let allowed = categories[&part.category]
        .as_array()
        .ok_or("Unknown category. Run categories.")?;
    if part.values.keys().any(|k| !allowed.iter().any(|v| v == k)) {
        return Err("Unknown category field".into());
    }
    if base.name.to_lowercase() != part.name.to_lowercase()
        && parts
            .iter()
            .any(|p| p.id != part.id && p.name.to_lowercase() == part.name.to_lowercase())
    {
        return Err("Possible duplicate. Search the catalog first.".into());
    }
    let article = part.article.trim().to_lowercase();
    let mut matches = Vec::new();
    if !article.is_empty() && base.article.trim().to_lowercase() != article {
        for p in &parts {
            if p.id != part.id && p.article.trim().to_lowercase() == article {
                matches.push(json!({"id":p.id,"name":p.name,"revision":p.revision}));
            }
        }
    }
    let token = if matches.is_empty() {
        if confirm.is_some() {
            return Err("Preview expired. Review again.".into());
        }
        None
    } else {
        let token = review_token(
            (lib.storage_key()?, id, restore, new_id, &part, &matches),
            confirm,
        )?;
        if !dry && confirm.is_none() {
            return Err("Article already in use. Review --dry-run and approve with --confirm-article TOKEN.".into());
        }
        Some(token)
    };
    if dry {
        if let Some(requested) = new_id {
            lib.check_new_id(requested)?;
            part.id = requested;
        }
        let mut preview = json!({"dryRun":true,"before":id.map(|_|base),"after":part});
        if let Some(token) = token {
            preview["articleMatches"] = json!(matches);
            preview["token"] = json!(token);
        }
        return Ok(preview);
    }
    let saved = if let Some(requested) = new_id {
        lib.create_numbered(part, requested)?
    } else {
        lib.save_card(part)?
    };
    Ok(json!({"id":saved.id,"revision":saved.revision}))
}
#[derive(Clone, Copy)]
struct Catalog<'a> {
    file: &'a Path,
    directory: Option<&'a Path>,
}

impl Catalog<'_> {
    fn resolve(self, read_only: bool) -> Result<(PathBuf, Library)> {
        let s = Settings::read(self.file)?;
        let location = if let Some(path) = self.directory {
            if !path.is_absolute() {
                return Err("--library requires an absolute folder path".into());
            }
            let canonical = path.canonicalize()?;
            let saved = s
                .library
                .iter()
                .chain(&s.libraries)
                .find(|v| v.path == path || v.path == canonical);
            match saved {
                Some(v) => v,
                None => {
                    let lib = if read_only {
                        Library::inspect(&canonical)?
                    } else {
                        Library::open(&canonical)?
                    };
                    return Ok((canonical, lib));
                }
            }
        } else {
            s.cli_location().ok_or("Open a library in DIYCat first")?
        };
        let lib = Library::open_checked(&location.path, &location.uuid, read_only)?;
        Ok((location.path.clone(), lib))
    }

    fn mutate(
        self,
        preview: bool,
        apply: impl FnOnce(&mut Library) -> Result<Value>,
    ) -> Result<Value> {
        let mut lib = self.open(preview)?;
        if preview {
            return apply(&mut lib);
        }
        remote::write(self.file, &mut lib, apply)
    }
    fn open(self, read_only: bool) -> Result<Library> {
        Ok(self.resolve(read_only)?.1)
    }
}

fn execute(file: &Path, args: Args) -> Result<Value> {
    let Args { command, library } = args;
    let catalog = Catalog {
        file,
        directory: library.as_deref(),
    };
    if library.is_some() && matches!(command, Command::Init { .. } | Command::Settings(_)) {
        return Err("--library is for catalog operations and libraries current only".into());
    }
    let (id, patch, review, restore) = match command {
        Command::Init { directory, profile } => {
            let _guard = backup::lock(file)?;
            let interface = match profile {
                Some(source) => serde_json::from_value(input(Some(source))?)?,
                None => Interface::default(),
            };
            Settings::initialize(file, interface, &directory)?;
            let uuid = Settings::read(file)?
                .library
                .ok_or("Library unavailable")?
                .uuid;
            return Ok(json!({"uuid":uuid}));
        }
        Command::Documents(cmd) => return documents::run(catalog, cmd),
        Command::Settings(cmd) => return preferences::run(file, cmd),
        Command::Libraries(cmd) => return libraries::run(catalog, cmd),
        Command::Records(cmd) => return records::run(catalog, cmd),
        Command::Photos(cmd) => return photos::run(catalog, cmd),
        Command::LegacyPurchases {
            file: source,
            confirm,
        } => {
            let rows = input(source)?;
            let _guard = backup::lock(file)?;
            let mut lib = catalog.open(confirm.is_none())?;
            if confirm.is_some()
                && Settings::read(file)?
                    .services
                    .contains_key(&format!("database-{}", lib.storage_key()?))
            {
                return Err("Import legacy purchases before connecting a remote database".into());
            }
            return lib.legacy_purchases(rows, confirm.as_deref());
        }
        Command::Create { file, review } => (None, input(file)?, review, None),
        Command::Update { id, file, review } => (Some(id), input(file)?, review, None),
        Command::Restore {
            id,
            version,
            revision,
            review,
        } => (
            Some(id),
            json!({"revision":revision}),
            review,
            Some(version),
        ),
        cmd => {
            let lib = catalog.open(true)?;
            return match cmd {
                Command::Projects(cmd) => reports::projects(&lib, cmd),
                Command::Stock(cmd) => reports::stock(&lib, cmd),
                Command::Categories => schema(&lib),
                Command::Schema => Ok(json!(lib.category_rules()?)),
                Command::History { id } => Ok(json!(lib.history(id)?)),
                Command::Get { id } => Ok(json!(lib.card(id)?)),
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
    catalog.mutate(review.dry_run, |lib| {
        write(
            lib,
            id,
            patch,
            review.dry_run,
            restore,
            review.confirm_article.as_deref(),
        )
    })
}
pub fn start() {
    let args = Args::parse();
    let result = std::env::home_dir()
        .ok_or_else(|| "Home unavailable".into())
        .and_then(|dir| execute(&super::settings_path(&dir), args));
    let result = result.and_then(|value| {
        writeln!(std::io::stdout().lock(), "{value}").map_err(|_| {
            "Could not deliver CLI output. Verify the saved state before retrying.".into()
        })
    });
    if let Err(e) = result {
        let _ = writeln!(
            std::io::stderr().lock(),
            "{}",
            json!({"error":e.to_string()})
        );
        std::process::exit(1);
    }
}
#[test]
fn preview_conflict_duplicate_and_undo() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let mut lib = Library::create(tmp.path())?;
    let doc = json!({"name":"BME280","category":"Sensors"});
    assert_eq!(schema(&lib)?, json!({}));
    assert!(write(&mut lib, None, doc.clone(), true, None, None).is_err());
    lib.save_entry(serde_json::from_value(
        json!({"id":-1,"revision":0,"name":"Sensors","kind":"category","fields":["Local field"],"rules":{"Local field":{"kind":"number","units":["V"],"initial":"5"}}}),
    )?)?;
    assert_eq!(schema(&lib)?, json!({"Sensors":["Local field"]}));
    let preview = write(&mut lib, None, doc.clone(), true, None, None)?;
    assert_eq!(preview["after"]["values"]["Local field"], "5");
    assert_eq!(preview["after"]["units"]["Local field"], "V");
    let mut invalid = doc.clone();
    invalid["units"] = json!({"Local field":"A"});
    assert!(write(&mut lib, None, invalid, true, None, None).is_err());
    assert!(lib.cards()?.is_empty());
    write(&mut lib, None, doc.clone(), false, None, None)?;
    assert!(write(&mut lib, None, doc, false, None, None).is_err());
    let change = json!({"revision":1,"name":"Updated"});
    write(&mut lib, Some(1), change.clone(), false, None, None)?;
    assert!(write(&mut lib, Some(1), change, false, None, None).is_err());
    write(
        &mut lib,
        Some(1),
        json!({"revision":2}),
        false,
        Some(1),
        None,
    )?;
    assert_eq!(lib.cards()?[0].name, "BME280");
    assert_eq!(lib.history(1)?.len(), 3);
    Ok(())
}
