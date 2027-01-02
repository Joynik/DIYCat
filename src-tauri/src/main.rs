mod backup;
mod card_files;
mod cli;
mod diagnostics;
mod fault;
mod library_picker;
mod rates;
#[cfg(test)]
mod rehearsal;
mod services;
mod settings;
mod snapshot;
use diycat_core::{Library, Part, Result};
use serde_json::{Value, json};
use services::remote;
use settings::{Interface, Location, Settings};
use snapshot::{Reply, Snapshot};
use std::path::{Path, PathBuf};
use tauri::Manager;

fn profile_dir(home: &Path) -> PathBuf {
    let root = home.join(".config/diycat");
    if option_env!("DIYCAT_COMPARISON") == Some("1") {
        root.join("engine/comparison")
    } else {
        root
    }
}

fn settings_path(home: &Path) -> PathBuf {
    profile_dir(home).join("settings.toml")
}

fn config(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(settings_path(&app.path().home_dir()?))
}

fn current(file: &Path) -> Result<Option<(PathBuf, Library)>> {
    selected(file, false)
}
fn selected(file: &Path, read_only: bool) -> Result<Option<(PathBuf, Library)>> {
    let Some(Location { path: root, uuid }) = Settings::read(file)?.library else {
        return Ok(None);
    };
    let library = Library::open_checked(&root, &uuid, read_only)?;
    Ok(Some((root, library)))
}

fn expected_library(
    file: &Path,
    path: &Path,
    uuid: &str,
    revision: Option<&str>,
) -> Result<Library> {
    let location = Settings::read(file)?.library.ok_or("Library unavailable")?;
    if location.path != path || location.uuid != uuid {
        return Err("Library changed".into());
    }
    let lib = Library::open_checked(path, uuid, false)?;
    if let Some(expected) = revision
        && lib.revision()? != expected
    {
        return Err("Record changed. Reopen the library.".into());
    }
    Ok(lib)
}

fn connect(file: &Path, root: &Path, create: bool) -> Result<Snapshot> {
    let library = if create {
        Settings::read(file)?.check_selection(root, None)?;
        Library::create(root)?
    } else {
        Library::open(root)?
    };
    activate(file, root, &library, false)
}

fn activate(file: &Path, root: &Path, library: &Library, relocated: bool) -> Result<Snapshot> {
    activate_named(file, root, library, relocated, None)
}

fn activate_named(
    file: &Path,
    root: &Path,
    library: &Library,
    relocated: bool,
    name: Option<String>,
) -> Result<Snapshot> {
    let mut state = if Settings::read(file)?
        .services
        .contains_key(&format!("database-{}", library.storage_key()?))
    {
        let mut mirror = Library::open_checked(root, &library.uuid()?, false)?;
        load_replica(file, root, &mut mirror)?
    } else {
        Snapshot::read(root, library)?
    };
    let location = Location {
        path: root.to_owned(),
        uuid: library.uuid()?,
    };
    Settings::modify(file, None, true, |s| {
        s.check_selection(&location.path, Some(&location.uuid))?;
        if let Some(name) = name {
            s.library_names.insert(location.key(), name);
        }
        s.select(location.clone(), relocated);
        state.name = s.name(&location).map(str::to_owned);
        Ok(())
    })?;
    Ok(state)
}

async fn background<T: Send + 'static>(
    operation: &'static str,
    job: impl FnOnce() -> Result<T> + Send + 'static,
) -> std::result::Result<T, String> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|err| {
            diagnostics::report(operation, &err);
            fault::message(&err)
        })?
        .map_err(|err| {
            diagnostics::report(operation, err.as_ref());
            fault::message(err.as_ref())
        })
}

#[tauri::command]
async fn csv_exchange(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    scope: diycat_core::exchange::Scope,
    text: Option<String>,
    token: Option<String>,
) -> std::result::Result<Reply, String> {
    background("csv_exchange", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, None)?;
        let Some(csv) = text else {
            return Ok(Reply::Json(serde_json::to_string(
                &library.export_csv(scope)?,
            )?));
        };
        let preview = if token.is_some() {
            remote::write(&file, &mut library, |lib| {
                lib.import_csv(scope, &csv, token.as_deref())
            })?
        } else {
            library.import_csv(scope, &csv, None)?
        };
        if token.is_some() {
            Snapshot::read(&path, &library)?.reply()
        } else {
            Ok(Reply::Json(serde_json::to_string(&preview)?))
        }
    })
    .await
}

#[tauri::command]
async fn save_csv(text: String) -> std::result::Result<bool, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("CSV", &["csv"])
        .set_file_name("diycat.csv")
        .save_file()
        .await
    else {
        return Ok(false);
    };
    background("save_csv", move || {
        use std::io::Write;
        let path = file.path();
        if !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("csv"))
        {
            return Err("Choose a .csv filename".into());
        }
        let mut temp = tempfile::NamedTempFile::new_in(path.parent().ok_or("Missing folder")?)?;
        temp.write_all(text.as_bytes())?;
        temp.as_file().sync_all()?;
        temp.persist_noclobber(path)?;
        Ok(true)
    })
    .await
}

#[tauri::command]
async fn load_photo(
    viewed: Location,
    app: tauri::AppHandle,
    name: String,
    thumbnail: bool,
    crop: Option<diycat_core::Crop>,
) -> std::result::Result<String, String> {
    background("load_photo", move || {
        let file = config(&app)?;
        read_photo(&file, &viewed, name, thumbnail, crop)
    })
    .await
}

fn read_photo(
    file: &Path,
    viewed: &Location,
    name: String,
    thumbnail: bool,
    crop: Option<diycat_core::Crop>,
) -> Result<String> {
    let root = &viewed.path;
    let lib = card_files::reader(file, root, &viewed.uuid)?;
    if name.len() == 69
        && name.ends_with(".webp")
        && name.as_bytes()[..64].iter().all(u8::is_ascii_hexdigit)
        && !root.join("images").join(&name).try_exists()?
    {
        services::cloud::fetch(file, root, &lib, &name)?;
    }
    match crop {
        Some(bounds) if thumbnail => lib.cropped_thumbnail(&name, &bounds),
        _ => lib.photo(&name, thumbnail),
    }
}

fn changed_since(file: &Path, viewed: &Location, revision: &str) -> Result<bool> {
    if Settings::read(file)?.library.as_ref() != Some(viewed) {
        return Ok(true);
    }
    let lib = Library::open_checked(&viewed.path, &viewed.uuid, true)?;
    Ok(lib.revision()? != revision)
}

#[tauri::command]
async fn library_changed(
    app: tauri::AppHandle,
    viewed: Location,
    revision: String,
) -> std::result::Result<bool, String> {
    background("library_changed", move || {
        changed_since(&config(&app)?, &viewed, &revision)
    })
    .await
}

fn load_replica(file: &Path, root: &Path, lib: &mut Library) -> Result<Snapshot> {
    let warning = remote::pull(file, lib)
        .err()
        .map(|e| fault::message(e.as_ref()));
    let mut state = Snapshot::read(root, lib)?;
    state.warning = warning;
    Ok(state)
}
#[tauri::command]
async fn load_library(app: tauri::AppHandle) -> std::result::Result<Reply, String> {
    background("load_library", move || {
        let file = config(&app)?;
        match current(&file)? {
            Some((root, mut lib)) => {
                let mut state = if services::profile(&file, "database")?.is_some() {
                    let _guard = backup::lock(&file)?;
                    if Settings::read(&file)?.library.map(|v| v.path) != Some(root.clone()) {
                        return Err("Library changed".into());
                    }
                    load_replica(&file, &root, &mut lib)?
                } else {
                    Snapshot::read(&root, &lib)?
                };
                state.name = Settings::read(&file)?
                    .name(&Location {
                        path: root,
                        uuid: lib.uuid()?,
                    })
                    .map(str::to_owned);
                state.reply()
            }
            None => Ok(Reply::Json("null".into())),
        }
    })
    .await
}

#[tauri::command]
async fn open_link(url: String) -> std::result::Result<(), String> {
    background("open_link", move || {
        let link = reqwest::Url::parse(&url)?;
        if !matches!(link.scheme(), "https" | "http")
            || link.host_str().is_none()
            || !link.username().is_empty()
            || link.password().is_some()
        {
            return Err("Invalid web link".into());
        }
        if !std::process::Command::new("/usr/bin/open")
            .arg(link.as_str())
            .status()?
            .success()
        {
            return Err("Unable to open the browser".into());
        }
        Ok(())
    })
    .await
}

#[tauri::command]
async fn inspect_media(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    confirmed: Option<Vec<String>>,
) -> std::result::Result<diycat_core::MediaReport, String> {
    background("inspect_media", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, None)?;
        if confirmed.is_none() {
            return library.inspect_media(None);
        }
        let digest = remote::cleanup_digest(&file, &library)?;
        library.inspect_media_at(confirmed.as_deref(), digest.as_deref())
    })
    .await
}

#[tauri::command]
async fn move_category(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    source: i64,
    parent: Option<i64>,
    siblings: Vec<i64>,
    revisions: Vec<(i64, i64)>,
) -> std::result::Result<Reply, String> {
    background("move_category", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, None)?;
        remote::write(&config(&app)?, &mut library, |lib| {
            lib.move_category(source, parent, &siblings, &revisions)
        })?;
        Snapshot::read(&path, &library)?.reply()
    })
    .await
}

#[tauri::command]
async fn save_notes(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    revision: String,
    notes: Vec<diycat_core::Entry>,
) -> std::result::Result<Reply, String> {
    background("save_notes", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, Some(&revision))?;
        remote::write(&config(&app)?, &mut library, |lib| lib.save_notes(notes))?;
        Snapshot::read(&path, &library)?.reply()
    })
    .await
}

#[tauri::command]
async fn reorder_notes(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    notes: Vec<(i64, i64)>,
) -> std::result::Result<Reply, String> {
    background("reorder_notes", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, None)?;
        remote::write(&config(&app)?, &mut library, |lib| {
            lib.reorder_notes(&notes)
        })?;
        Snapshot::read(&path, &library)?.reply()
    })
    .await
}

#[tauri::command]
async fn remove_record(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    request: diycat_core::Removal,
) -> std::result::Result<Reply, String> {
    background("remove_record", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let mut library = expected_library(&file, &path, &uuid, None)?;
        remote::write(&config(&app)?, &mut library, |lib| {
            lib.remove_record(request)
        })?;
        Snapshot::read(&path, &library)?.reply()
    })
    .await
}

fn validate_desktop_entry(entry: &diycat_core::Entry) -> Result<()> {
    if matches!(
        entry.kind,
        diycat_core::Kind::Purchase | diycat_core::Kind::Expense
    ) && entry.date.is_empty()
    {
        return Err("Invalid date".into());
    }
    Ok(())
}

#[tauri::command]
async fn save_entry(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    revision: String,
    entry: diycat_core::Entry,
) -> std::result::Result<Reply, String> {
    background("save_entry", move || {
        let _guard = backup::lock(&config(&app)?)?;
        let mut library = expected_library(&config(&app)?, &path, &uuid, Some(&revision))?;
        validate_desktop_entry(&entry)?;
        services::cloud::upload(&config(&app)?, &entry.photos)?;
        let saved = remote::write(&config(&app)?, &mut library, |lib| lib.save_entry(entry))?;
        snapshot::with_library(
            json!({"saved": saved}),
            Some(Snapshot::read(&path, &library)?),
        )
    })
    .await
}
#[tauri::command]
async fn save_component(
    app: tauri::AppHandle,
    uuid: String,
    path: PathBuf,
    revision: String,
    part: Part,
) -> std::result::Result<Value, String> {
    background("save_component", move || {
        let _guard = backup::lock(&config(&app)?)?;
        let mut library = expected_library(&config(&app)?, &path, &uuid, Some(&revision))?;
        services::cloud::upload(&config(&app)?, &part.photos)?;
        let saved = remote::write(&config(&app)?, &mut library, |lib| lib.save_card(part))?;
        Ok(json!({"saved":saved,"revision":library.revision()?}))
    })
    .await
}

#[tauri::command]
fn load_preferences(app: tauri::AppHandle) -> std::result::Result<Option<Interface>, String> {
    let path = config(&app).map_err(|e| fault::message(e.as_ref()))?;
    if !path.try_exists().map_err(|e| fault::message(&e))? {
        return Ok(None);
    }
    Settings::read(&path)
        .map(|s| Some(s.interface))
        .map_err(|e| {
            diagnostics::report("load_preferences", e.as_ref());
            fault::message(e.as_ref())
        })
}
#[tauri::command]
fn save_preferences(app: tauri::AppHandle, prefs: Value) -> std::result::Result<(), String> {
    let path = config(&app).map_err(|e| fault::message(e.as_ref()))?;
    save_interface(&path, prefs).map_err(|e| {
        diagnostics::report("save_preferences", e.as_ref());
        fault::message(e.as_ref())
    })
}

#[tauri::command]
fn show_ready_window(window: tauri::WebviewWindow) -> std::result::Result<(), String> {
    window.show().map_err(|err| err.to_string())
}

fn main() {
    if std::env::args_os().nth(1).is_some_and(|v| {
        !v.to_string_lossy().starts_with("-psn") && !v.to_string_lossy().starts_with("-NS")
    }) {
        return cli::start();
    }
    tauri::Builder::default()
        .manage(library_picker::Pending::default())
        .invoke_handler(tauri::generate_handler![
            backup::maintenance,
            rates::rates,
            services::cash_rate,
            services::service,
            show_ready_window,
            load_preferences,
            save_preferences,
            load_library,
            library_changed,
            load_photo,
            card_files::card_history,
            card_files::project_history,
            card_files::export_document,
            csv_exchange,
            save_csv,
            library_picker::choose_library,
            library_picker::create_library,
            save_entry,
            remove_record,
            reorder_notes,
            save_notes,
            open_link,
            inspect_media,
            move_category,
            save_component
        ])
        .build(tauri::generate_context!())
        .expect("Failed to start DIYCat")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::ExitRequested { .. }) {
                let result = config(app).and_then(|file| {
                    if !file.exists() {
                        return Ok(());
                    }
                    let _guard = backup::lock(&file)?;
                    backup::run(&file, "exit", None)
                });
                if let Err(err) = result {
                    diagnostics::report("backup_exit", err.as_ref());
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn remembered_library_is_never_replaced_implicitly() -> Result<()> {
        let home = tempfile::tempdir()?;
        let prefs = home.path().join("settings/settings.toml");
        let root = home.path().join("library");
        fs::create_dir(&root)?;
        assert!(current(&prefs)?.is_none());
        connect(&prefs, &root, true)?;
        assert!(current(&prefs)?.unwrap().1.cards()?.is_empty());
        fs::rename(&root, home.path().join("moved"))?;
        assert!(current(&prefs).is_err());
        assert!(!root.exists());
        fs::create_dir(&root)?;
        Library::create(&root)?;
        assert!(current(&prefs).is_err());
        connect(&prefs, &home.path().join("moved"), false)?;
        assert!(current(&prefs)?.is_some());
        Ok(())
    }
}

#[test]
fn writes_check_path_even_when_uuid_and_version_match() -> Result<()> {
    let home = tempfile::tempdir()?;
    let folder = home.path().join("original");
    std::fs::create_dir(&folder)?;
    let file = home.path().join("settings.toml");
    connect(&file, &folder, true)?;
    let (_, mut lib) = current(&file)?.unwrap();
    let uuid = lib.uuid()?;
    let old = lib.revision()?;
    let viewed = Location {
        path: folder.clone(),
        uuid: uuid.clone(),
    };
    assert!(!changed_since(&file, &viewed, &old)?);
    let dest = home.path().join("target");
    std::fs::create_dir(&dest)?;
    let copy = lib.relocate_copy(&dest)?;
    connect(&file, &copy, false)?;
    assert!(changed_since(&file, &viewed, &old)?);
    let err = read_photo(
        &file,
        &viewed,
        format!("{}.webp", "a".repeat(64)),
        true,
        None,
    )
    .unwrap_err();
    assert_eq!(err.to_string(), "Library changed");
    assert!(expected_library(&file, &folder, &uuid, Some(&old)).is_err());
    assert!(expected_library(&file, &copy, &uuid, Some(&old)).is_ok());
    connect(&file, &folder, false)?;
    lib.save_entry(serde_json::from_value(
        json!({"kind":"note","id":-1,"revision":0,"name":"External update"}),
    )?)?;
    assert!(changed_since(&file, &viewed, &old)?);
    assert!(expected_library(&file, &folder, &uuid, Some(&old)).is_err());
    assert_eq!(
        expected_library(&file, &folder, &uuid, Some(&lib.revision()?))?
            .entries()?
            .len(),
        1
    );
    Ok(())
}

#[test]
fn desktop_requires_a_date_only_for_purchases_and_expenses() -> Result<()> {
    for kind in [
        "purchase",
        "expense",
        "note",
        "project",
        "category",
        "reference",
    ] {
        let mut entry: diycat_core::Entry =
            serde_json::from_value(json!({"id":-1,"name":"Record","revision":0,"kind":kind}))?;
        assert_eq!(
            validate_desktop_entry(&entry).is_err(),
            matches!(kind, "purchase" | "expense")
        );
        entry.date = "2026-12-29".into();
        validate_desktop_entry(&entry)?;
    }
    Ok(())
}

fn save_interface(path: &Path, changes: Value) -> Result<()> {
    Settings::modify(path, None, true, |s| s.patch_interface(&changes))
}

#[test]
fn desktop_patch_preserves_concurrent_cli_settings() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let file = dir.path().join("settings.toml");
    Settings::update(&file, |s| s.interface.currency = "EUR".into())?;
    save_interface(&file, json!({"dark":true}))?;
    let actual = json!(Settings::read(&file)?.interface);
    assert_eq!(actual["currency"], "EUR");
    assert_eq!(actual["dark"], true);
    assert!(save_interface(&file, json!({"currency":"invalid"})).is_err());
    assert_eq!(json!(Settings::read(&file)?.interface), actual);
    Ok(())
}
