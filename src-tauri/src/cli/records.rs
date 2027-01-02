use super::*;
use diycat_core::Kind;

#[derive(Subcommand)]
pub(super) enum Records {
    /// List IDs by kind, without notes or position details
    List {
        #[arg(value_parser=["category","reference","project","purchase","expense","note"])]
        kind: String,
    },
    /// Inspect a record by its local ID
    Get { id: i64 },
    /// Edit a category or reference list. Include kind and revision. Category rules merge by
    /// field and attribute. Use fieldRenames for linked renames, or parent and siblings for a
    /// separate tree move. Review impact and repeat with --confirm TOKEN to save.
    Configure {
        id: i64,
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Remove one record after reviewing links and stock. Repeat with --confirm TOKEN.
    Remove {
        #[arg(value_parser=["component","category","note","purchase","expense","project"])]
        kind: String,
        id: i64,
        #[arg(long)]
        revision: i64,
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Set the order of all notes using JSON [[id,revision],...]. Preview first.
    OrderNotes {
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Patch one purchase, project, expense or note. Include kind and revision. Lines replace the full list.
    /// Purchases require expectReceipt. Repeat with --confirm TOKEN to save.
    Update {
        id: i64,
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Preview a single new JSON record. Repeat with --confirm TOKEN to save.
    /// Purchases require expectReceipt. A mismatch blocks the write.
    #[command(
        after_long_help = r#"Read one JSON object from stdin or --file. Supply kind and name.
Additional fields by kind (some depend on the record):
  category   parent, categoryOrder, slug, inactive, fields, rules
  reference  fields, labels, colors, defaultValue, receipts, organizers
  project    group, status, inactive, slug, notes, lines
  purchase   date, group, number, status, expectReceipt, notes, lines
  expense    date, project, notes, lines
  note       notes, date (YYYY-MM-DD)

Category fields are ordered local names. Use a parent record ID for inheritance.
Rule kinds: string, text, number, range, pair, boolean, radio, checkbox.
Use initial for a field default and defaultValue for a reference list.
Example:
  {"kind":"category","name":"Sensors","fields":["Power"],"rules":{"Power":{"kind":"number","units":["W"]}}}

Check after, receipt and balances before confirming. Create components with
diycat create --dry-run. Read inherited rules with diycat schema."#
    )]
    Create {
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
}

pub(super) fn run(catalog: Catalog<'_>, cmd: Records) -> Result<Value> {
    let read = || catalog.open(true);
    match cmd {
        Records::List { kind } => {
            let target: Kind = serde_json::from_value(Value::String(kind))?;
            Ok(Value::Array(
                read()?
                    .entries()?
                    .into_iter()
                    .filter(|e| e.kind == target)
                    .map(|e| {
                        let mut summary=json!({"id":e.id,"revision":e.revision,"kind":e.kind,"name":e.name,
                    "parent":e.parent,"status":e.status,"date":e.date,"number":e.number,
                    "group":e.group,"project":e.project});
                        if e.kind==Kind::Note {summary["noteOrder"]=json!(e.note_order);}
                        if e.kind == Kind::Category{
                            summary["categoryOrder"]=json!(e.category_order);
                            summary["categoryKey"]=json!(e.category_key());
                        }
                        summary
                    })
                    .collect(),
            ))
        }
        Records::Remove {
            kind,
            id,
            revision,
            confirm,
        } => {
            let _guard = backup::lock(catalog.file)?;
            catalog.mutate(confirm.is_none(), |lib| {
                lib.review_removal(
                    serde_json::from_value(json!(kind))?,
                    id,
                    revision,
                    confirm.as_deref(),
                )
            })
        }
        Records::OrderNotes {
            file: source,
            confirm,
        } => {
            let notes: Vec<(i64, i64)> = serde_json::from_value(input(source)?)?;
            let _guard = backup::lock(catalog.file)?;
            catalog.mutate(confirm.is_none(), |lib| {
                lib.review_note_order(&notes, confirm.as_deref())
            })
        }
        Records::Get { id } => Ok(json!(read()?.record(id)?)),
        Records::Configure {
            id,
            file: source,
            confirm,
        } => {
            let body = input(source)?;
            let _guard = backup::lock(catalog.file)?;
            catalog.mutate(confirm.is_none(), |lib| {
                lib.configure_record(id, body, confirm.as_deref())
            })
        }
        Records::Create {
            file: source,
            confirm,
        } => write_record(catalog, None, source, confirm.as_deref()),
        Records::Update {
            id,
            file: source,
            confirm,
        } => write_record(catalog, Some(id), source, confirm.as_deref()),
    }
}

fn write_record(
    catalog: Catalog<'_>,
    id: Option<i64>,
    source: Option<PathBuf>,
    confirm: Option<&str>,
) -> Result<Value> {
    let body = input(source)?;
    let _guard = backup::lock(catalog.file)?;
    catalog.mutate(confirm.is_none(), |lib| match id {
        Some(id) => lib.propose_record_update(id, body, confirm),
        None => lib.propose_record(body, confirm),
    })
}
