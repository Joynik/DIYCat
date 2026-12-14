mod backup;
mod cli;
mod diagnostics;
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
            err.to_string()
        })?
        .map_err(|err| {
            diagnostics::report(operation, err.as_ref());
            err.to_string()
        })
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
    let path = config(&app).map_err(|e| e.to_string())?;
    if !path.try_exists().map_err(|e| e.to_string())? {
        return Ok(None);
    }
    Settings::read(&path)
        .map(|s| Some(s.interface))
        .map_err(|e| {
            diagnostics::report("load_preferences", e.as_ref());
            e.to_string()
        })
}
#[tauri::command]
fn save_preferences(app: tauri::AppHandle, prefs: Interface) -> std::result::Result<(), String> {
    let path = config(&app).map_err(|e| e.to_string())?;
    Settings::update(&path, |s| s.interface = prefs).map_err(|e| {
        diagnostics::report("save_preferences", e.as_ref());
        e.to_string()
    })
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
            load_preferences,
            save_preferences,
            load_library,
            load_photo,
            choose_library,
            save_entry,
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
