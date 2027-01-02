use super::*;
use serde::{Deserialize, Serialize};
use std::fs;

#[derive(Serialize, Deserialize, Clone)]
#[serde(default, deny_unknown_fields)]
pub struct Policy {
    startup: bool,
    exit: bool,
    daily: bool,
    hour: u8,
    keep: usize,
}
impl Default for Policy {
    fn default() -> Self {
        Self {
            startup: true,
            exit: true,
            daily: false,
            hour: 18,
            keep: 10,
        }
    }
}
#[derive(Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Backup {
    pub(crate) policy: Policy,
    pub(crate) folder: Option<PathBuf>,
    policies: std::collections::BTreeMap<String, Policy>,
    files: Vec<String>,
    schedules: std::collections::BTreeMap<String, Schedule>,
}
#[derive(Default, Serialize, Deserialize)]
struct Schedule {
    day: String,
    version: String,
}
impl Backup {
    pub(crate) fn set_folder(&mut self, folder: Option<PathBuf>) {
        if self.folder != folder {
            self.folder = folder;
            self.files.clear();
            self.schedules.clear();
        }
    }
    pub(crate) fn policy(&self, location: Option<&Location>) -> &Policy {
        location
            .and_then(|loc| {
                self.policies
                    .get(&Library::archive_key(&loc.uuid, &loc.path))
            })
            .unwrap_or(&self.policy)
    }
    pub(crate) fn set_policy(&mut self, location: Option<&Location>, policy: Policy) {
        if let Some(loc) = location {
            self.policies
                .insert(Library::archive_key(&loc.uuid, &loc.path), policy);
        } else {
            self.policy = policy;
        }
    }
    fn last(&self, prefix: &str) -> Option<&String> {
        self.files
            .iter()
            .rev()
            .find(|name| name.starts_with(prefix))
    }
    pub fn validate(&self) -> Result<()> {
        if std::iter::once(&self.policy)
            .chain(self.policies.values())
            .any(|p| !(1..=1000).contains(&p.keep) || p.hour > 23)
        {
            return Err("Invalid retention or hour".into());
        }
        Ok(())
    }
}
fn writer_file(file: &Path) -> Result<fs::File> {
    let dir = file
        .parent()
        .ok_or("No configuration folder")?
        .join("engine");
    fs::create_dir_all(&dir)?;
    let writer = fs::File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("writer.lock"))?;
    Ok(writer)
}
pub fn wait_for_writer(file: &Path) -> Result<fs::File> {
    let writer = writer_file(file)?;
    writer.lock()?;
    Ok(writer)
}
pub fn lock(file: &Path) -> Result<fs::File> {
    let writer = writer_file(file)?;
    writer
        .try_lock()
        .map_err(|_| "Library busy. Retry shortly.")?;
    Ok(writer)
}
pub fn run(file: &Path, action: &str, clock: Option<(String, u8)>) -> Result<()> {
    let settings = Settings::read(file)?;
    let mut b = settings.backup;
    let Some(folder) = &b.folder else {
        return if action == "manual" {
            Err("Choose a backup folder first".into())
        } else {
            Ok(())
        };
    };
    let Some(loc) = settings.library else {
        return Err("Library unavailable".into());
    };
    let key = Library::archive_key(&loc.uuid, &loc.path);
    let prefix = format!("DIYCat-{key}-");
    let policy = b.policies.get(&key).unwrap_or(&b.policy);
    let last = b
        .last(&prefix)
        .is_some_and(|name| folder.join(name).is_file());
    let schedule = b.schedules.entry(key).or_default();
    match action {
        "startup" if policy.startup => (),
        "exit" if policy.exit => (),
        "daily"
            if policy.daily
                && clock.as_ref().is_some_and(|(day, h)| {
                    *h >= policy.hour && (*day != schedule.day || !last)
                }) => {}
        "manual" => (),
        _ => return Ok(()),
    }
    let Some((_, lib)) = current(file)? else {
        return Err("Library unavailable".into());
    };

    let version = format!("{prefix}{}", lib.revision()?);
    if action != "manual" && schedule.version == version && last {
        return Ok(());
    }
    let dest = lib.archive(folder)?;
    b.files.push(
        dest.file_name()
            .ok_or("Invalid archive name")?
            .to_string_lossy()
            .into_owned(),
    );
    schedule.version = version;
    if action == "daily" {
        schedule.day = clock.ok_or("Missing clock")?.0;
    }
    while b.files.iter().filter(|s| s.starts_with(&prefix)).count() > policy.keep {
        let index = b
            .files
            .iter()
            .position(|s| s.starts_with(&prefix))
            .ok_or("Invalid archive index")?;
        let name = b.files.remove(index);
        if name
            .strip_prefix(&prefix)
            .and_then(|v| v.strip_suffix(".zip"))
            .is_some_and(|v| v.parse::<u128>().is_ok())
        {
            let old = folder.join(name);
            if old.try_exists()? {
                fs::remove_file(old)?;
            }
        }
    }
    Settings::update(file, |s| s.backup = b)
}

fn status(file: &Path) -> Result<Value> {
    let settings = Settings::read(file)?;
    let names: std::collections::BTreeMap<_, _> = settings
        .library
        .iter()
        .chain(&settings.libraries)
        .filter_map(|loc| settings.name(loc).map(|name| (&loc.path, name)))
        .collect();
    let b = &settings.backup;
    let last = settings.library.as_ref().and_then(|loc| {
        b.last(&format!(
            "DIYCat-{}-",
            Library::archive_key(&loc.uuid, &loc.path)
        ))
    });
    let metadata = last.and_then(|name| {
        let path = Path::new(name);
        if path.file_name()?.to_str()? != name {
            return None;
        }
        fs::symlink_metadata(b.folder.as_ref()?.join(name))
            .ok()
            .filter(|m| m.is_file())
    });
    let modified = metadata
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|elapsed| elapsed.as_millis() as u64);
    Ok(
        json!({"names": names, "bytes":metadata.map(|m|m.len()), "modified":modified, "unavailable":b.folder.as_ref().is_some_and(|folder|!folder.is_dir()),"folder":b.folder,"policy":b.policy(settings.library.as_ref()),"last":last,"location":settings.library,"libraries":settings.libraries,"cliDefault":settings.cli_default}),
    )
}

#[tauri::command]
pub async fn maintenance(
    app: tauri::AppHandle,
    action: String,
    expected: Option<Location>,
    target: Option<Location>,
    confirmation: Option<String>,
    policy: Option<Policy>,
    clock: Option<(String, u8)>,
) -> std::result::Result<Reply, String> {
    let mut archive = None;
    if action == "restore" {
        let Some(handle) = rfd::AsyncFileDialog::new()
            .add_filter("DIYCat", &["zip"])
            .pick_file()
            .await
        else {
            return Ok(Reply::Json("null".into()));
        };
        archive = Some(handle);
    }
    let mut folder = None;
    if matches!(action.as_str(), "restore" | "move" | "destination") {
        let Some(handle) = rfd::AsyncFileDialog::new().pick_folder().await else {
            return Ok(Reply::Json("null".into()));
        };
        folder = Some(handle.path().to_owned());
    }
    if matches!(action.as_str(), "move" | "restore") {
        let accepted = rfd::AsyncMessageDialog::new()
            .set_title("DIYCat")
            .set_description(confirmation.ok_or("Missing confirmation")?)
            .set_buttons(rfd::MessageButtons::OkCancel)
            .show()
            .await;
        if accepted != rfd::MessageDialogResult::Ok {
            return Ok(Reply::Json("null".into()));
        }
    }
    background("maintenance", move || {
        let file = config(&app)?;
        if action == "read" {
            return snapshot::with_library(status(&file)?, None);
        }
        let _guard = lock(&file)?;
        let before = Settings::read(&file)?;
        if before.library != expected {
            return Err("Library changed".into());
        }
        let mut switched = None;
        match action.as_str() {
            "default" => {
                Settings::modify(&file, None, true, |s| s.set_default(target))?;
            }
            "switch" | "forget" => {
                let target = target.ok_or("Choose a library")?;
                if !before.libraries.contains(&target) {
                    return Err("Library changed".into());
                }
                if action == "switch" {
                    let lib = Library::open_checked(&target.path, &target.uuid, false)?;
                    switched = Some(activate(&file, &target.path, &lib, false)?);
                } else {
                    Settings::modify(&file, None, true, |s| s.forget(&target))?;
                }
            }
            "open_destination" => {
                let dir = before
                    .backup
                    .folder
                    .as_ref()
                    .filter(|path| path.is_absolute() && path.is_dir())
                    .ok_or("Choose an existing absolute backup directory")?;
                if !std::process::Command::new("/usr/bin/open")
                    .arg(dir)
                    .status()?
                    .success()
                {
                    return Err("Unable to open backup folder".into());
                }
            }
            "destination" => Settings::modify(&file, None, true, |s| s.set_backup_folder(folder))?,
            "policy" => {
                let policy = policy.ok_or("Missing policy")?;
                Settings::update(&file, |s| s.backup.set_policy(s.library.as_ref(), policy))?
            }
            "move" | "restore" => {
                let parent = folder.ok_or("Missing folder")?;
                if let Some(loc) = Settings::read(&file)?.library
                    && let Ok(root) = loc.path.canonicalize()
                    && parent.canonicalize()?.starts_with(root)
                {
                    return Err("Choose a folder outside the active library".into());
                }
                let root = if let Some(handle) = archive {
                    diycat_core::archive::restore(handle.path(), &parent)?
                } else {
                    current(&file)?
                        .ok_or("Library unavailable")?
                        .1
                        .relocate_copy(&parent)?
                };
                let library = Library::open(&root)?;
                switched = Some(activate(&file, &root, &library, action == "move")?);
            }
            other => run(&file, other, clock)?,
        }
        snapshot::with_library(status(&file)?, switched)
    })
    .await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn retention_and_schedule() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let file = tmp.path().join("settings.toml");
        let root = tmp.path().join("catalog");
        fs::create_dir(&root)?;
        connect(&file, &root, true)?;
        let guard = lock(&file)?;
        assert!(lock(&file).is_err());
        drop(guard);
        Settings::update(&file, |s| {
            s.backup.folder = Some(tmp.path().into());
            s.backup.policy.keep = 1;
            s.backup.policy.daily = true;
        })?;
        run(&file, "daily", Some(("today".into(), 17)))?;
        assert!(Settings::read(&file)?.backup.files.is_empty());
        run(&file, "daily", Some(("today".into(), 18)))?;
        let first = tmp.path().join(&Settings::read(&file)?.backup.files[0]);
        run(&file, "exit", None)?;
        assert!(first.exists());
        run(&file, "manual", None)?;
        assert!(!first.exists());
        assert_eq!(Settings::read(&file)?.backup.files.len(), 1);
        Ok(())
    }
}
#[test]
fn daily_backup_does_not_skip_second_library() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let file = dir.path().join("prefs.toml");
    Settings::update(&file, |s| {
        s.backup.folder = Some(dir.path().into());
        s.backup.policy.daily = true;
        s.backup.policy.startup = false;
    })?;
    for name in ["a", "b"] {
        let root = dir.path().join(name);
        fs::create_dir(&root)?;
        connect(&file, &root, true)?;
        run(&file, "daily", Some(("2026-10-01".into(), 19)))?;
    }
    assert_eq!(Settings::read(&file)?.backup.files.len(), 2);
    Ok(())
}

#[test]
fn returning_to_previous_folder_keeps_its_schedule() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let file = dir.path().join("prefs.toml");
    Settings::update(&file, |s| {
        s.backup.folder = Some(dir.path().into());
        s.backup.policy.daily = true;
    })?;
    for name in ["a", "b", "a"] {
        let root = dir.path().join(name);
        let create = !root.exists();
        if create {
            fs::create_dir(&root)?;
        }
        connect(&file, &root, create)?;
        run(&file, "daily", Some(("2026-10-01".into(), 19)))?;
    }
    assert_eq!(Settings::read(&file)?.backup.files.len(), 2);
    Ok(())
}
#[test]
fn retention_keeps_verified_copy_when_project_media_is_missing() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let file = dir.path().join("prefs.toml");
    let root = dir.path().join("lib");
    fs::create_dir(&root)?;
    connect(&file, &root, true)?;
    Settings::update(&file, |s| {
        s.backup.folder = Some(dir.path().into());
        s.backup.policy.keep = 1;
    })?;
    run(&file, "manual", None)?;
    let first = Settings::read(&file)?.backup.files;
    let mut lib = current(&file)?.unwrap().1;
    let project=lib.save_entry(serde_json::from_value(json!({"kind":"project","name":"P","id":-1,"revision":0,"photos":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="]}))?)?;
    fs::remove_file(root.join("images").join(&project.photos[0]))?;
    assert!(run(&file, "exit", None).is_err());
    let settings = Settings::read(&file)?;
    assert_eq!(settings.library.unwrap().path, root);
    assert_eq!(settings.backup.files, first);
    assert!(dir.path().join(&first[0]).is_file());
    Ok(())
}

#[test]
fn backup_status_can_be_read_during_scheduled_backup() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let file = tmp.path().join("settings.toml");
    let _guard = lock(&file)?;
    assert!(lock(&file).is_err());
    assert_eq!(status(&file)?["policy"]["keep"], 10);
    Ok(())
}

#[test]
fn invalid_destination_keeps_last_backup_and_folder() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut settings = Settings::default();
    for name in ["A", "B"] {
        let path = dir.path().join(name);
        fs::create_dir_all(path.join("images"))?;
        settings.select(
            Location {
                path,
                uuid: name.into(),
            },
            false,
        );
    }
    let good = dir.path().canonicalize()?;
    settings.set_backup_folder(Some(good.clone()))?;
    settings.backup.files.push("previous.zip".into());
    for name in ["A/images", "B"] {
        assert!(
            settings
                .set_backup_folder(Some(dir.path().join(name)))
                .is_err()
        );
        assert_eq!(settings.backup.folder.as_ref(), Some(&good));
        assert_eq!(settings.backup.files, ["previous.zip"]);
    }
    Ok(())
}

#[test]
fn cloned_libraries_do_not_prune_each_other() -> Result<()> {
    let home = tempfile::tempdir()?;
    let file = home.path().join("prefs.toml");
    let root = home.path().join("original");
    fs::create_dir(&root)?;
    connect(&file, &root, true)?;
    Settings::update(&file, |s| {
        s.backup.folder = Some(home.path().into());
        s.backup.policy.keep = 1;
    })?;
    run(&file, "manual", None)?;
    let last =
        || -> Result<PathBuf> { Ok(home.path().join(status(&file)?["last"].as_str().unwrap())) };
    let first = last()?;
    assert_eq!(status(&file)?["bytes"], fs::metadata(&first)?.len());
    assert!(status(&file)?["modified"].as_u64().unwrap() > 0);
    let copy = current(&file)?.unwrap().1.relocate_copy(home.path())?;
    connect(&file, &copy, false)?;
    assert!(status(&file)?["last"].is_null());
    Settings::update(&file, |s| {
        s.backup.set_policy(
            s.library.as_ref(),
            Policy {
                keep: 2,
                ..Default::default()
            },
        )
    })?;
    assert_eq!(status(&file)?["policy"]["keep"], 2);
    run(&file, "manual", None)?;
    let other = last()?;
    assert!(first.is_file());
    connect(&file, &root, false)?;
    run(&file, "exit", None)?;
    assert_eq!(status(&file)?["policy"]["keep"], 1);
    assert_eq!(last()?, first);
    run(&file, "manual", None)?;
    assert!(!first.exists() && other.is_file());
    fs::remove_file(last()?)?;
    assert!(status(&file)?["bytes"].is_null());
    Ok(())
}
