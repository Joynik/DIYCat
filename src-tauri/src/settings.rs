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
    pub currency: String,
    pub usd: i64,
    pub eur: i64,
    pub first: String,
    pub last: String,
    pub email: String,
    pub avatar: String,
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
            currency: "UAH".into(),
            usd: 0,
            eur: 0,
            first: String::new(),
            last: String::new(),
            email: String::new(),
            avatar: String::new(),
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
    pub rates: Option<crate::rates::Rates>,
    pub backup: crate::backup::Backup,
    pub interface: Interface,
    pub library: Option<Location>,
}

impl Settings {
    fn validate(&self) -> Result<()> {
        self.backup.validate()?;
        let ui = &self.interface;
        if ui.first.chars().count() > 150
            || ui.last.chars().count() > 150
            || ui.email.len() > 512
            || (!ui.avatar.is_empty()
                && (!ui.avatar.starts_with("data:image/png;base64,") || ui.avatar.len() > 512000))
            || !matches!(ui.currency.as_str(), "UAH" | "USD" | "EUR")
            || !(0..=1_000_000_000).contains(&ui.usd)
            || !(0..=1_000_000_000).contains(&ui.eur)
            || !matches!(ui.lang.as_str(), "en" | "ru" | "uk")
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
