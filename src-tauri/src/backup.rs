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
    policy: Policy,
    folder: Option<PathBuf>,
    version: String,
    day: String,
    files: Vec<String>,
}
impl Backup {
    pub fn validate(&self) -> Result<()> {
        if !(1..=1000).contains(&self.policy.keep) || self.policy.hour > 23 {
            return Err("Invalid retention or hour".into());
        }
        Ok(())
    }
}
pub fn lock(file: &Path) -> Result<fs::File> {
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
    writer
        .try_lock()
        .map_err(|_| "Library busy. Retry shortly.")?;
    Ok(writer)
}
pub fn run(file: &Path, action: &str, clock: Option<(String, u8)>) -> Result<()> {
    let mut b = Settings::read(file)?.backup;
    let Some(folder) = &b.folder else {
        return if action == "manual" {
            Err("Choose a backup folder first".into())
        } else {
            Ok(())
        };
    };
    match action {
        "startup" if b.policy.startup => (),
        "exit" if b.policy.exit => (),
        "daily"
            if b.policy.daily
                && clock
                    .as_ref()
                    .is_some_and(|(day, h)| *h >= b.policy.hour && *day != b.day) => {}
        "manual" => (),
        _ => return Ok(()),
    }
    let Some((_, lib)) = current(file)? else {
        return Err("Library unavailable".into());
    };
    let prefix = format!("DIYCat-{}-", lib.uuid()?);
    let version = format!("{prefix}{}", lib.revision()?);
    if action != "manual"
        && b.version == version
        && b.files
            .last()
            .is_some_and(|name| folder.join(name).is_file())
    {
        return Ok(());
    }
    let dest = lib.archive(folder)?;
    b.files.push(
        dest.file_name()
            .ok_or("Invalid archive name")?
            .to_string_lossy()
            .into_owned(),
    );
    b.version = version;
    if action == "daily" {
        b.day = clock.unwrap().0;
    }
    while b.files.iter().filter(|s| s.starts_with(&prefix)).count() > b.policy.keep {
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

#[tauri::command]
pub async fn maintenance(
    app: tauri::AppHandle,
    action: String,
    policy: Option<Policy>,
    clock: Option<(String, u8)>,
) -> std::result::Result<Value, String> {
    let mut archive = None;
    if action == "restore" {
        let Some(handle) = rfd::AsyncFileDialog::new()
            .add_filter("DIYCat", &["zip"])
            .pick_file()
            .await
        else {
            return Ok(Value::Null);
        };
        archive = Some(handle);
    }
    let mut folder = None;
    if matches!(action.as_str(), "restore" | "move" | "destination") {
        let Some(handle) = rfd::AsyncFileDialog::new().pick_folder().await else {
            return Ok(Value::Null);
        };
        folder = Some(handle.path().to_owned());
    }
    background("maintenance", move || {
        let file = config(&app)?;
        let _guard = lock(&file)?;
        match action.as_str() {
            "destination" => Settings::update(&file, |s| {
                if s.backup.folder != folder {
                    s.backup = Backup {
                        folder,
                        policy: s.backup.policy.clone(),
                        ..Default::default()
                    }
                }
            })?,
            "policy" => {
                let policy = policy.ok_or("Missing policy")?;
                Settings::update(&file, |s| s.backup.policy = policy)?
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
                connect(&file, &root, false)?;
                Settings::update(&file, |s| {
                    s.backup.version.clear();
                    s.backup.day.clear();
                })?;
            }
            "read" => (),
            other => run(&file, other, clock)?,
        }
        let b = Settings::read(&file)?.backup;
        Ok(json!({"folder":b.folder,"policy":b.policy,"last":b.files.last()}))
    })
    .await
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn retention_and_schedule() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let file = tmp.path().join("diycat.toml");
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
