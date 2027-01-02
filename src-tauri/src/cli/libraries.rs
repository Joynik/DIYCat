use super::*;
use clap::Args;
use std::fs;

#[derive(Args)]
pub(super) struct Change {
    /// Absolute folder path. Use the exact saved path for switch or forget.
    #[arg(long)]
    directory: PathBuf,
    /// Omit to preview. Repeat the same command with the returned token to apply.
    #[arg(long)]
    confirm: Option<String>,
}

#[derive(Subcommand)]
pub(super) enum Libraries {
    /// Show the active and other remembered folders without opening their databases
    List,
    /// Verify and print the catalog selected for this invocation, including --library
    Current,
    /// Pin a known folder for CLI operations without switching the desktop
    SetDefault(Change),
    /// Follow the desktop selection again
    ClearDefault {
        #[arg(long)]
        confirm: Option<String>,
    },
    /// Create in an existing empty folder and select it
    Create(Change),
    /// Register and select an existing library
    Open(Change),
    /// Select a remembered folder after checking its identity
    Switch(Change),
    /// Copy the active library into a destination folder, verify and switch. Keep the original.
    Relocate(Change),
    /// Remove a non-active path from the saved list. Never remove files.
    Forget(Change),
}
fn list(s: &Settings) -> Value {
    json!({"active":s.library,"others":s.libraries,"default":s.cli_default,"effective":s.cli_location()})
}

fn default_change(
    file: &Path,
    directory: Option<PathBuf>,
    confirm: Option<String>,
) -> Result<Value> {
    let _guard = backup::lock(file)?;
    Settings::modify(file, None, confirm.is_some(), |s| {
        let before = list(s);
        let target = if let Some(path) = directory {
            if !path.is_absolute() {
                return Err("Supply an absolute path".into());
            }
            let canonical = path.canonicalize()?;
            Some(
                s.library
                    .iter()
                    .chain(&s.libraries)
                    .find(|v| v.path == path || v.path == canonical)
                    .ok_or("Unknown library. Use libraries open.")?
                    .clone(),
            )
        } else {
            None
        };
        let action = if target.is_some() {
            "set-default"
        } else {
            "clear-default"
        };
        s.set_default(target)?;
        let after = list(s);
        let token = review_token(
            ("libraries", file, action, &before, &after),
            confirm.as_deref(),
        )?;
        let plan = json!({"action":action,"previous":before["default"],"default":s.cli_default,"effective":s.cli_location()});
        Ok(
            json!({"operation":"libraries","before":before,"plan":plan,"after":after,"token":token,"dryRun":confirm.is_none()}),
        )
    })
}

pub(super) fn run(catalog: Catalog<'_>, cmd: Libraries) -> Result<Value> {
    let file = catalog.file;
    if catalog.directory.is_some() && !matches!(cmd, Libraries::Current) {
        return Err("--library is for catalog operations and libraries current only".into());
    }
    let (action, Change { directory, confirm }) = match cmd {
        Libraries::Current => {
            let (path, lib) = catalog.resolve(true)?;
            return Ok(json!({"path":path,"uuid":lib.uuid()?}));
        }
        Libraries::SetDefault(c) => return default_change(file, Some(c.directory), c.confirm),
        Libraries::ClearDefault { confirm } => return default_change(file, None, confirm),
        Libraries::List => return Ok(list(&Settings::read(file)?)),
        Libraries::Create(c) => ("create", c),
        Libraries::Open(c) => ("open", c),
        Libraries::Switch(c) => ("switch", c),
        Libraries::Relocate(c) => ("relocate", c),
        Libraries::Forget(c) => ("forget", c),
    };
    if !directory.is_absolute() {
        return Err("Supply an absolute path".into());
    }
    let _guard = backup::lock(file)?;
    let s = Settings::read(file)?;
    let before = list(&s);
    let mut path = if action == "forget" {
        directory.clone()
    } else {
        directory.canonicalize()?
    };
    let remembered = s.libraries.iter().find(|l| l.path == path);
    let mut uuid = None;
    let mut revision = None;
    match action {
        "create" => {
            if fs::read_dir(&path)?.next().is_some() {
                return Err("Choose an empty folder".into());
            }
        }
        "open" | "switch" => {
            let lib = if action == "switch" {
                let target = remembered.ok_or("Unknown library. Use libraries open.")?;
                Library::open_checked(&path, &target.uuid, true)?
            } else {
                Library::inspect(&path)?
            };
            uuid = Some(lib.uuid()?);
        }
        "relocate" => {
            let (root, lib) = selected(file, true)?.ok_or("Open a library first")?;
            if !path.is_dir() || path.starts_with(root.canonicalize()?) {
                return Err("Choose a folder outside the library".into());
            }
            uuid = Some(lib.uuid()?);
            revision = Some(lib.revision()?);
        }
        "forget" => {
            if remembered.is_some() && s.cli_default.as_ref() == remembered {
                return Err("Change the CLI default before forgetting this library".into());
            }
            uuid = Some(
                remembered
                    .ok_or("Choose an inactive saved library")?
                    .uuid
                    .clone(),
            );
        }
        _ => unreachable!(),
    }
    if matches!(action, "create" | "open" | "switch") {
        s.check_selection(&path, uuid.as_deref())?;
    }
    let token = review_token(
        ("libraries", file, action, &before, &path, &uuid, &revision),
        confirm.as_deref(),
    )?;
    let plan = json!({"action":action,"directory":path,"uuid":uuid});
    let mut after = Value::Null;
    if confirm.is_some() {
        if action == "forget" {
            let target = remembered.ok_or("Library changed")?;
            Settings::modify(file, None, true, |s| s.forget(target))?;
        } else {
            if action == "relocate" {
                let (_, lib) = selected(file, true)?.ok_or("Library unavailable")?;
                path = lib.relocate_copy(&path)?;
            }
            let lib = match uuid {
                Some(ref id) => Library::open_checked(&path, id, false)?,
                None => Library::create(&path)?,
            };
            activate(file, &path, &lib, action == "relocate")?;
        }
        after = list(&Settings::read(file)?);
    }
    Ok(
        json!({"operation":"libraries","before":before,"plan":plan,"after":after,"token":token,"dryRun":confirm.is_none()}),
    )
}
