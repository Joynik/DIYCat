mod backup;
mod cli;
mod diagnostics;
mod fault;
mod rates;
mod settings;
use diycat_core::{Library, Part, Result};
use serde_json::{Value, json};
use settings::{Interface, Location, Settings};
use std::path::{Path, PathBuf};
use tauri::Manager;

fn config(app: &tauri::AppHandle) -> Result<PathBuf> {
    Ok(app.path().home_dir()?.join(".config/diycat/diycat.toml"))
}

fn current(file: &Path) -> Result<Option<(PathBuf, Library)>> {
    let Some(Location { path: root, uuid }) = Settings::read(file)?.library else {
        return Ok(None);
    };
    let library = Library::open(&root)?;
    if library.uuid()? != uuid {
        return Err("The configured folder contains a different library".into());
    }
    Ok(Some((root, library)))
}

fn snapshot(root: &Path, library: &Library) -> Result<Value> {
    Ok(
        json!({"path":root,"uuid":library.uuid()?,"parts":library.cards()?,"entries":library.entries()?}),
    )
}

fn connect(file: &Path, root: &Path, create: bool) -> Result<Value> {
    let library = if create {
        Library::create(root)?
    } else {
        Library::open(root)?
    };
    let state = snapshot(root, &library)?;
    let location = Location {
        path: root.to_owned(),
        uuid: library.uuid()?,
    };
    Settings::update(file, |s| s.library = Some(location))?;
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
    scope: diycat_core::exchange::Scope,
    text: Option<String>,
    token: Option<String>,
) -> std::result::Result<Value, String> {
    background("csv_exchange", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (root, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        let Some(csv) = text else {
            return Ok(serde_json::to_value(library.export_csv(scope)?)?);
        };
        let preview = library.import_csv(scope, &csv, token.as_deref())?;
        if token.is_some() {
            snapshot(&root, &library)
        } else {
            Ok(serde_json::to_value(preview)?)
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
    app: tauri::AppHandle,
    name: String,
    thumbnail: bool,
) -> std::result::Result<String, String> {
    background("load_photo", move || {
        current(&config(&app)?)?
            .ok_or("Library unavailable")?
            .1
            .photo(&name, thumbnail)
    })
    .await
}

#[tauri::command]
async fn load_library(app: tauri::AppHandle) -> std::result::Result<Option<Value>, String> {
    background("load_library", move || {
        current(&config(&app)?)?
            .map(|(root, lib)| snapshot(&root, &lib))
            .transpose()
    })
    .await
}

#[tauri::command]
async fn choose_library(
    app: tauri::AppHandle,
    create: bool,
) -> std::result::Result<Option<Value>, String> {
    let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(None);
    };
    background("choose_library", move || {
        let _guard = backup::lock(&config(&app)?)?;
        connect(&config(&app)?, folder.path(), create).map(Some)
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
    confirmed: Option<Vec<String>>,
) -> std::result::Result<diycat_core::MediaReport, String> {
    background("inspect_media", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (_, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        library.inspect_media(confirmed.as_deref())
    })
    .await
}

#[tauri::command]
async fn move_category(
    app: tauri::AppHandle,
    uuid: String,
    source: i64,
    parent: Option<i64>,
    siblings: Vec<i64>,
    revisions: Vec<(i64, i64)>,
) -> std::result::Result<Value, String> {
    background("move_category", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (root, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        library.move_category(source, parent, &siblings, &revisions)?;
        snapshot(&root, &library)
    })
    .await
}

#[tauri::command]
async fn save_notes(
    app: tauri::AppHandle,
    uuid: String,
    notes: Vec<diycat_core::Entry>,
) -> std::result::Result<Value, String> {
    background("save_notes", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (_, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        Ok(json!(library.save_notes(notes)?))
    })
    .await
}

#[tauri::command]
async fn reorder_notes(
    app: tauri::AppHandle,
    uuid: String,
    notes: Vec<(i64, i64)>,
) -> std::result::Result<Value, String> {
    background("reorder_notes", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (root, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        library.reorder_notes(&notes)?;
        snapshot(&root, &library)
    })
    .await
}

#[tauri::command]
async fn remove_record(
    app: tauri::AppHandle,
    uuid: String,
    request: diycat_core::Removal,
) -> std::result::Result<Value, String> {
    background("remove_record", move || {
        let file = config(&app)?;
        let _guard = backup::lock(&file)?;
        let (root, mut library) = current(&file)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        library.remove_record(request)?;
        snapshot(&root, &library)
    })
    .await
}

#[tauri::command]
async fn save_entry(
    app: tauri::AppHandle,
    uuid: String,
    entry: diycat_core::Entry,
) -> std::result::Result<diycat_core::Entry, String> {
    background("save_entry", move || {
        let _guard = backup::lock(&config(&app)?)?;
        let (_, mut library) = current(&config(&app)?)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed".into());
        }
        library.save_entry(entry)
    })
    .await
}
#[tauri::command]
async fn save_component(
    app: tauri::AppHandle,
    uuid: String,
    part: Part,
) -> std::result::Result<Part, String> {
    background("save_component", move || {
        let _guard = backup::lock(&config(&app)?)?;
        let (_, mut library) = current(&config(&app)?)?.ok_or("Library unavailable")?;
        if library.uuid()? != uuid {
            return Err("Library changed. Reopen the catalog.".into());
        }
        library.save(part)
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
fn save_preferences(app: tauri::AppHandle, prefs: Interface) -> std::result::Result<(), String> {
    let path = config(&app).map_err(|e| fault::message(e.as_ref()))?;
    Settings::update(&path, |s| s.interface = prefs).map_err(|e| {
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
        .invoke_handler(tauri::generate_handler![
            backup::maintenance,
            rates::rates,
            rates::cash_rate,
            show_ready_window,
            load_preferences,
            save_preferences,
            load_library,
            load_photo,
            csv_exchange,
            save_csv,
            choose_library,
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
        let prefs = home.path().join("settings/diycat.toml");
        let root = home.path().join("library");
        fs::create_dir(&root)?;
        assert!(current(&prefs)?.is_none());
        connect(&prefs, &root, true)?;
        assert!(current(&prefs)?.unwrap().1.parts()?.is_empty());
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
