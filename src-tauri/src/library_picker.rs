use crate::{
    Library, Location, Reply, Result, Settings, activate_named, background, backup, config,
    connect, fault,
};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};

struct Pick {
    root: PathBuf,
    expected: Option<Location>,
}

#[derive(Default)]
pub(super) struct Pending(Mutex<Option<Pick>>);

#[tauri::command]
pub(super) async fn choose_library(
    app: tauri::AppHandle,
    pending: tauri::State<'_, Pending>,
    create: bool,
) -> std::result::Result<Reply, String> {
    let file = config(&app).map_err(|_| "settings")?;
    let expected = Settings::read(&file)
        .map_err(|e| fault::message(e.as_ref()))?
        .library;
    let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(Reply::Json("null".into()));
    };
    let root = folder.path().canonicalize().map_err(|_| "libraryMissing")?;
    if create {
        let response = serde_json::to_string(&root).map_err(|_| "settings")?;
        *pending.0.lock().map_err(|_| "settings")? = Some(Pick { root, expected });
        return Ok(Reply::Json(response));
    }
    background("choose_library", move || {
        let _guard = backup::lock(&file)?;
        if Settings::read(&file)?.library != expected {
            return Err("Library changed".into());
        }
        connect(&file, &root, false)?.reply()
    })
    .await
}

// Only a directory returned by the native picker can be used for creation.
#[tauri::command]
pub(super) async fn create_library(
    app: tauri::AppHandle,
    pending: tauri::State<'_, Pending>,
    path: PathBuf,
    name: String,
) -> std::result::Result<Reply, String> {
    let pick = pending
        .0
        .lock()
        .map_err(|_| "settings")?
        .take()
        .ok_or("stale")?;
    background("create_library", move || {
        create(&config(&app)?, pick, &path, &name)?.reply()
    })
    .await
}

fn create(file: &Path, pick: Pick, path: &Path, name: &str) -> Result<crate::Snapshot> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Invalid library name".into());
    }
    let _guard = backup::lock(file)?;
    let state = Settings::read(file)?;
    if path != pick.root || path.canonicalize()? != pick.root || state.library != pick.expected {
        return Err("Library changed".into());
    }
    state.check_selection(path, None)?;
    let lib = Library::create(path)?;
    activate_named(file, path, &lib, false, Some(name.to_owned()))
}

#[test]
fn name_follows_selected_library_and_not_cli_default() -> Result<()> {
    let home = tempfile::tempdir()?;
    let file = home.path().join("settings.toml");
    let folder = tempfile::tempdir()?;
    let root = folder.path().canonicalize()?;
    let pick = || Pick {
        root: root.clone(),
        expected: None,
    };
    assert!(create(&file, pick(), home.path(), "My parts").is_err());
    assert!(create(&file, pick(), &root, "  ").is_err());
    assert!(!root.join("catalog.sqlite3").exists());
    let created = create(&file, pick(), &root, "  My parts  ")?;
    assert_eq!(created.name.as_deref(), Some("My parts"));
    let first = Settings::read(&file)?.library.unwrap();
    Settings::modify(&file, None, true, |s| s.set_default(Some(first.clone())))?;
    let other = tempfile::tempdir()?;
    let other_path = other.path().canonicalize()?;
    assert!(
        create(
            &file,
            Pick {
                root: other_path.clone(),
                expected: None
            },
            &other_path,
            "Stale"
        )
        .is_err()
    );
    assert!(!other_path.join("catalog.sqlite3").exists());
    assert!(connect(&file, &other_path, true)?.name.is_none());
    let saved = Settings::read(&file)?;
    assert!(saved.cli_location() == Some(&first));
    assert_eq!(saved.name(&first), Some("My parts"));
    let detached = home.path().join("Detached");
    std::fs::rename(&root, &detached)?;
    std::fs::create_dir(&root)?;
    let replacement = Pick {
        root: root.clone(),
        expected: saved.library.clone(),
    };
    assert!(create(&file, replacement, &root, "Replacement").is_err());
    assert!(std::fs::read_dir(&root)?.next().is_none());
    std::fs::rename(detached, &root)?;
    assert_eq!(
        connect(&file, &root, false)?.name.as_deref(),
        Some("My parts")
    );
    Ok(())
}
