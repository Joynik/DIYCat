use super::*;
use diycat_core::Document;

// A delayed command must not read a different copy of the library after a switch.
pub(super) fn reader(file: &Path, path: &Path, uuid: &str) -> Result<Library> {
    let location = Settings::read(file)?.library.ok_or("Library unavailable")?;
    if location.path != path || location.uuid != uuid {
        return Err("Library changed".into());
    }
    Library::open_checked(path, uuid, true)
}

#[tauri::command]
pub(super) async fn card_history(
    app: tauri::AppHandle,
    path: PathBuf,
    uuid: String,
    id: i64,
    through: i64,
) -> std::result::Result<Vec<Part>, String> {
    background("card_history", move || {
        reader(&config(&app)?, &path, &uuid)?.history_page(id, through)
    })
    .await
}

#[tauri::command]
pub(super) async fn export_document(
    app: tauri::AppHandle,
    path: PathBuf,
    uuid: String,
    document: Document,
) -> std::result::Result<bool, String> {
    let ext = document
        .export_extension()
        .map_err(|e| fault::message(e.as_ref()))?;
    let Some(target) = rfd::AsyncFileDialog::new()
        .add_filter(&ext, [ext.as_str()].as_slice())
        .set_file_name(&document.name)
        .save_file()
        .await
    else {
        return Ok(false);
    };
    background("export_document", move || {
        reader(&config(&app)?, &path, &uuid)?.export_document(&document, target.path())?;
        Ok(true)
    })
    .await
}

#[test]
fn delayed_reads_reject_a_library_switch() -> Result<()> {
    let first = tempfile::tempdir()?;
    let second = tempfile::tempdir()?;
    let temp = tempfile::tempdir()?;
    let file = temp.path().join("test.toml");
    connect(&file, first.path(), true)?;
    let uuid = Library::open(first.path())?.uuid()?;
    assert!(reader(&file, first.path(), &uuid).is_ok());
    assert!(reader(&file, first.path(), "stale").is_err());
    connect(&file, second.path(), true)?;
    assert!(reader(&file, first.path(), &uuid).is_err());
    Ok(())
}

#[tauri::command]
pub(super) async fn project_history(
    app: tauri::AppHandle,
    path: PathBuf,
    uuid: String,
    id: i64,
) -> std::result::Result<Vec<serde_json::Value>, String> {
    background("project_history", move || {
        reader(&config(&app)?, &path, &uuid)?.project_history(id)
    })
    .await
}
