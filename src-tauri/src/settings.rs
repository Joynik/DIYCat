use diycat_core::Result;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};

static WRITE: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Debug, PartialEq)]
#[serde(default, deny_unknown_fields)]
pub struct Interface {
    lang: String,
    dark: bool,
    accent: String,
    compact: bool,
    dense: bool,
    pinned: std::collections::BTreeMap<String, Vec<i64>>,
    grid: bool,
    folded: std::collections::BTreeMap<String, Vec<i64>>,
    hide: bool,
    pub currency: String,
    pub usd: i64,
    pub eur: i64,
    #[serde(rename = "usdSource")]
    pub usd_source: String,
    #[serde(rename = "eurSource")]
    pub eur_source: String,
}

impl Default for Interface {
    fn default() -> Self {
        Self {
            lang: "en".into(),
            accent: "#ffad0a".into(),
            dark: false,
            compact: false,
            dense: false,
            pinned: Default::default(),
            grid: false,
            folded: Default::default(),
            hide: false,
            currency: "UAH".into(),
            usd: 0,
            eur: 0,
            usd_source: String::new(),
            eur_source: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, PartialEq, Eq, Clone)]
#[serde(deny_unknown_fields)]
pub struct Location {
    pub path: PathBuf,
    pub uuid: String,
}

impl Location {
    pub fn key(&self) -> String {
        format!("{}:{}", self.uuid, self.path.display())
    }
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub services: std::collections::BTreeMap<String, crate::services::Profile>,
    pub rates: Option<crate::rates::Rates>,
    pub backup: crate::backup::Backup,
    pub interface: Interface,
    pub library: Option<Location>,
    pub cli_default: Option<Location>,
    #[serde(default)]
    pub libraries: Vec<Location>,
    pub library_names: std::collections::BTreeMap<String, String>,
}

pub(crate) fn merge(target: &mut Value, patch: &Value) -> Result<()> {
    for (k, v) in patch.as_object().ok_or("Expected a settings object")? {
        if target.get(k).is_none() || v.is_null() {
            return Err("Unknown or empty setting".into());
        }
        target[k] = v.clone();
    }
    Ok(())
}

impl Settings {
    pub fn check_selection(&self, path: &Path, uuid: Option<&str>) -> Result<()> {
        if self
            .cli_default
            .as_ref()
            .is_some_and(|v| v.path == path && Some(v.uuid.as_str()) != uuid)
        {
            return Err("Library changed".into());
        }
        Ok(())
    }

    pub fn patch_interface(&mut self, data: &Value) -> Result<()> {
        let mut ui = json!(self.interface);
        merge(&mut ui, data)?;
        for code in ["usd", "eur"] {
            let key = format!("{code}Source");
            if data.get(code).is_some() && data.get(&key).is_none() {
                ui[&key] = json!(if data[code] == 0 { "" } else { "manual" });
            }
        }
        self.interface = serde_json::from_value(ui).map_err(|_| "Invalid interface settings")?;
        Ok(())
    }

    pub fn cli_location(&self) -> Option<&Location> {
        self.cli_default.as_ref().or(self.library.as_ref())
    }

    pub fn set_default(&mut self, target: Option<Location>) -> Result<()> {
        if let Some(loc) = &target {
            if !self.library.iter().chain(&self.libraries).any(|v| v == loc) {
                return Err("Library changed".into());
            }
            crate::Library::open_checked(&loc.path, &loc.uuid, true)?;
        }
        self.cli_default = target;
        Ok(())
    }

    pub fn name(&self, loc: &Location) -> Option<&str> {
        self.library_names.get(&loc.key()).map(String::as_str)
    }

    pub fn select(&mut self, location: Location, relocated: bool) {
        if relocated
            && let Some(name) = self
                .library
                .as_ref()
                .and_then(|old| self.name(old))
                .map(str::to_owned)
        {
            self.library_names.insert(location.key(), name);
        }
        if relocated && self.cli_default.is_some() && self.cli_default == self.library {
            self.cli_default = Some(location.clone());
        }
        if self.library.as_ref() != Some(&location)
            && let Some(old) = self.library.replace(location.clone())
        {
            self.libraries.retain(|v| v.path != old.path);
            self.libraries.insert(0, old);
        }
        self.libraries.retain(|v| v.path != location.path);
    }

    pub fn forget(&mut self, target: &Location) -> Result<()> {
        if self.cli_default.as_ref() == Some(target) {
            return Err("Change the CLI default before forgetting this library".into());
        }
        let index = self
            .libraries
            .iter()
            .position(|v| v == target)
            .ok_or("Library changed")?;
        self.library_names.remove(&target.key());
        self.libraries.remove(index);
        Ok(())
    }
    fn validate(&self) -> Result<()> {
        self.backup.validate()?;
        let ui = &self.interface;
        if !matches!(ui.currency.as_str(), "UAH" | "USD" | "EUR")
            || !(0..=1_000_000_000).contains(&ui.usd)
            || !(0..=1_000_000_000).contains(&ui.eur)
        {
            return Err("Invalid currency or rate".into());
        }
        if !matches!(ui.lang.as_str(), "en" | "ru" | "uk")
            || !ui
                .accent
                .strip_prefix('#')
                .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|v| v.is_ascii_hexdigit()))
        {
            return Err("Invalid language or accent in settings.toml".into());
        }
        Ok(())
    }
    pub fn read(file: &Path) -> Result<Self> {
        if !file.try_exists()? {
            return Ok(Self::default());
        }
        let prefs = toml::from_str::<Self>(&fs::read_to_string(file)?)?;
        prefs.validate()?;
        Ok(prefs)
    }
    pub fn update(file: &Path, change: impl FnOnce(&mut Self)) -> Result<()> {
        Self::modify(file, None, true, |s| {
            change(s);
            Ok(())
        })
    }
    pub fn initialize(file: &Path, interface: Interface, root: &Path) -> Result<()> {
        Self::modify(file, Some(root), true, |s| {
            s.interface = interface;
            Ok(())
        })
    }
    pub fn modify<T>(
        file: &Path,
        root: Option<&Path>,
        save: bool,
        change: impl FnOnce(&mut Self) -> Result<T>,
    ) -> Result<T> {
        let _lock = WRITE.lock().map_err(|_| "Settings lock unavailable")?;
        let dir = file
            .parent()
            .ok_or("Missing config directory")?
            .join("engine");
        fs::create_dir_all(&dir)?;
        let guard = fs::File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(dir.join("settings.lock"))?;
        guard.lock()?;
        if root.is_some() && file.try_exists()? {
            return Err("This profile already has settings. Use the library picker.".into());
        }
        let mut settings = Self::read(file)?;
        let result = change(&mut settings)?;
        settings.validate()?;
        if !save {
            return Ok(result);
        }
        if let Some(root) = root {
            let path = root.canonicalize()?;
            let location = Location {
                uuid: crate::Library::create(&path)?.uuid()?,
                path,
            };
            settings.select(location, false);
        }
        let parent = file.parent().ok_or("Missing config directory")?;
        fs::create_dir_all(parent)?;
        let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
        tmp.write_all(toml::to_string_pretty(&settings)?.as_bytes())?;
        tmp.as_file().sync_all()?;
        if root.is_some() {
            tmp.persist_noclobber(file)?;
        } else {
            tmp.persist(file)?;
        }
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn missing_settings_start_empty_and_invalid_settings_are_not_overwritten() -> Result<()> {
        let home = tempfile::tempdir()?;
        let path = crate::settings_path(home.path());
        assert!(Settings::read(&path)?.library.is_none());
        assert!(!path.try_exists()?);
        fs::create_dir_all(path.parent().unwrap())?;
        fs::write(&path, "[invalid")?;
        assert!(Settings::update(&path, |s| s.interface.dark = true).is_err());
        assert_eq!(fs::read_to_string(&path)?, "[invalid");
        Ok(())
    }

    #[test]
    fn independent_changes_preserve_other_sections() -> Result<()> {
        let home = tempfile::tempdir()?;
        let path = home.path().join(".config/diycat/settings.toml");
        Settings::update(&path, |s| s.interface.dark = true)?;
        Settings::update(&path, |s| {
            s.library = Some(Location {
                path: home.path().join("Деталі"),
                uuid: "abc".into(),
            })
        })?;
        Settings::update(&path, |s| s.interface.lang = "uk".into())?;
        let settings = Settings::read(&path)?;
        assert!(settings.interface.dark);
        assert_eq!(settings.interface.lang, "uk");
        assert_eq!(settings.library.unwrap().uuid, "abc");
        Ok(())
    }
    #[test]
    fn broken_settings_are_not_overwritten() -> Result<()> {
        let home = tempfile::tempdir()?;
        let path = home.path().join("settings.toml");
        for bad in [
            "[invalid",
            "[interface]\naccent='invalid'",
            "[interface]\nlang='invalid'",
        ] {
            fs::write(&path, bad)?;
            assert!(Settings::update(&path, |s| s.interface.dark = true).is_err());
            assert_eq!(fs::read_to_string(&path)?, bad);
        }
        Ok(())
    }
}

#[test]
fn interface_rejects_retired_identity_fields() {
    for field in ["first", "last", "email", "avatar"] {
        assert!(serde_json::from_value::<Interface>(serde_json::json!({(field):"demo"})).is_err());
    }
}

impl Settings {
    pub fn set_backup_folder(&mut self, path: Option<PathBuf>) -> Result<()> {
        let folder = path
            .map(|path| -> Result<_> {
                if !path.is_absolute() || !path.is_dir() {
                    return Err("Choose an existing absolute backup directory".into());
                }
                let dest = path.canonicalize()?;
                for loc in self.library.iter().chain(&self.libraries) {
                    if dest
                        .starts_with(loc.path.canonicalize().unwrap_or_else(|_| loc.path.clone()))
                    {
                        return Err("Select a backup folder outside the library".into());
                    }
                }
                tempfile::tempfile_in(&dest)?;
                Ok(dest)
            })
            .transpose()?;
        self.backup.set_folder(folder);
        Ok(())
    }
}
