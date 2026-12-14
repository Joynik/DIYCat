use diycat_core::Result;
use serde::{Deserialize, Serialize};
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
    grid: bool,
    hide: bool,
}

impl Default for Interface {
    fn default() -> Self {
        Self {
            lang: "en".into(),
            accent: "#ffad0a".into(),
            dark: false,
            compact: false,
            grid: false,
            hide: false,
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Location {
    pub path: PathBuf,
    pub uuid: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub backup: crate::backup::Backup,
    pub interface: Interface,
    pub library: Option<Location>,
}

impl Settings {
    fn validate(&self) -> Result<()> {
        self.backup.validate()?;
        let ui = &self.interface;
        if !matches!(ui.lang.as_str(), "en" | "ru" | "uk")
            || !ui
                .accent
                .strip_prefix('#')
                .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|v| v.is_ascii_hexdigit()))
        {
            return Err("Invalid language or accent in diycat.toml".into());
        }
        Ok(())
    }
    pub fn read(file: &Path) -> Result<Self> {
        if !file.try_exists()? {
            return Ok(Self::default());
        }
        let prefs: Self = toml::from_str(&fs::read_to_string(file)?)?;
        prefs.validate()?;
        Ok(prefs)
    }
    pub fn update(file: &Path, change: impl FnOnce(&mut Self)) -> Result<()> {
        let _lock = WRITE.lock().map_err(|_| "Settings lock unavailable")?;
        let mut settings = Self::read(file)?;
        change(&mut settings);
        settings.validate()?;
        let parent = file.parent().ok_or("Missing config directory")?;
        fs::create_dir_all(parent)?;
        let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
        tmp.write_all(toml::to_string_pretty(&settings)?.as_bytes())?;
        tmp.as_file().sync_all()?;
        tmp.persist(file)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn independent_changes_preserve_other_sections() -> Result<()> {
        let home = tempfile::tempdir()?;
        let path = home.path().join(".config/diycat/diycat.toml");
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
        let path = home.path().join("diycat.toml");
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
