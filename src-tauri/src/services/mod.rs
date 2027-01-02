pub(super) mod cloud;
pub(super) mod remote;
use super::*;
use reqwest::blocking::Client;
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
const SERVICE: &str = "DIYCat.providers";
const FAILURE: &str = "Service unavailable";
#[derive(Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    endpoint: String,
    account: String,
    #[serde(default)]
    disabled: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    kind: String,
    action: String,
    endpoint: String,
    secret: String,
    remote: bool,
    #[serde(default)]
    confirmed: bool,
    expected: Option<Location>,
}
fn key(kind: &str, location: Option<&Location>) -> Result<String> {
    if kind == "rates" {
        return Ok(kind.into());
    }
    let loc = location.ok_or("Library unavailable")?;
    Ok(format!(
        "{}-{}",
        kind,
        Library::archive_key(&loc.uuid, &loc.path)
    ))
}
pub(super) fn profile(file: &Path, kind: &str) -> Result<Option<Profile>> {
    let mut s = Settings::read(file)?;
    Ok(s.services
        .remove(&key(kind, s.library.as_ref())?)
        .filter(|p| !p.disabled))
}
pub(super) fn library_profile(file: &Path, kind: &str, lib: &Library) -> Result<Option<Profile>> {
    Ok(Settings::read(file)?
        .services
        .remove(&format!("{kind}-{}", lib.storage_key()?))
        .filter(|p| !p.disabled))
}
fn secret(profile: &Profile) -> Result<String> {
    let bytes = get_generic_password(SERVICE, &profile.account).map_err(|_| FAILURE)?;
    String::from_utf8(bytes).map_err(|_| FAILURE.into())
}
fn client() -> Result<Client> {
    Ok(Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| FAILURE)?)
}
fn parse_rate(data: &Value, code: &str) -> Option<i64> {
    let row = if let Some(rows) = data.as_array() {
        rows.iter().find(|row| {
            row["currency"]
                .as_str()
                .is_some_and(|c| c.eq_ignore_ascii_case(code))
        })?
    } else {
        data
    };
    if !row["currency"].as_str()?.eq_ignore_ascii_case(code) {
        return None;
    }
    let rate = row["ask"]
        .as_f64()
        .or_else(|| row["ask"].as_str()?.parse::<f64>().ok())?;
    (0.0001..=100000.)
        .contains(&rate)
        .then_some((rate * 10000.).round() as i64)
}
fn api_rate(code: &str, token: &str) -> Result<i64> {
    if !matches!(code, "USD" | "EUR")
        || token.is_empty()
        || !token
            .bytes()
            .all(|v| v.is_ascii_alphanumeric() || matches!(v, b'-' | b'_'))
    {
        return Err(FAILURE.into());
    }
    let url = format!(
        "https://api.minfin.com.ua/mb/latest/{token}/?currency={}",
        code.to_lowercase()
    );
    let data = client()?
        .get(url)
        .send()
        .and_then(|r| r.error_for_status()?.json::<Value>())
        .map_err(|_| FAILURE)?;
    parse_rate(&data, code).ok_or_else(|| FAILURE.into())
}
#[tauri::command]
pub async fn cash_rate(
    app: tauri::AppHandle,
    currency: String,
) -> std::result::Result<i64, String> {
    background("cash_rate", move || {
        match profile(&config(&app)?, "rates")? {
            None => Ok(rates::cash_rate(currency)?),
            Some(p) => api_rate(&currency, &secret(&p)?),
        }
    })
    .await
}
fn public(p: Option<&Profile>) -> Value {
    json!({"remote":p.is_some_and(|p| !p.disabled),"endpoint":p.map(|p|p.endpoint.as_str()).unwrap_or_default()})
}
fn configure(file: &Path, request: Request) -> Result<Value> {
    let Request {
        kind,
        action,
        endpoint,
        secret: input,
        remote,
        confirmed,
        expected,
    } = request;
    let save = action == "save";
    if save && kind == "database" && remote && !confirmed {
        return Err(FAILURE.into());
    }
    let _lock = if save {
        Some(backup::lock(file)?)
    } else {
        None
    };
    let state = Settings::read(file)?;
    if state.library != expected {
        return Err("Library changed".into());
    }
    if !matches!(kind.as_str(), "rates" | "images" | "database") {
        return Err(FAILURE.into());
    }
    let id = key(&kind, expected.as_ref())?;
    let old = state.services.get(&id);
    if action == "read" {
        return Ok(public(old));
    }
    if !matches!(action.as_str(), "test" | "save") {
        return Err(FAILURE.into());
    }
    let mut next = old.cloned().filter(|_| kind != "rates");
    if let Some(p) = &mut next {
        p.disabled = !remote;
    }
    if remote {
        let stored;
        let reuse = input.trim().is_empty();
        let token = if reuse {
            let saved = next
                .as_ref()
                .filter(|p| p.endpoint == endpoint)
                .ok_or(FAILURE)?;
            stored = secret(saved)?;
            stored.as_str()
        } else {
            input.trim()
        };
        if token.is_empty() || token.len() > 8192 {
            return Err(FAILURE.into());
        }
        match kind.as_str() {
            "rates" => {
                for currency in ["USD", "EUR"] {
                    api_rate(currency, token)?;
                }
            }
            "images" => cloud::check(&endpoint, token)?,
            _ => remote::connect(&endpoint, token, expected.as_ref().ok_or(FAILURE)?, save)?,
        }
        if save && !reuse {
            let account = format!(
                "{}-{}",
                id,
                SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos()
            );
            set_generic_password(SERVICE, &account, token.as_bytes()).map_err(|_| FAILURE)?;
            next = Some(Profile {
                endpoint: if kind == "rates" {
                    String::new()
                } else {
                    endpoint
                },
                account,
                disabled: false,
            });
        }
    } else if !save {
        if kind == "rates" {
            for currency in ["USD", "EUR"] {
                rates::cash_rate(currency.into())?;
            }
        } else if let Some(loc) = expected.as_ref() {
            Library::open_checked(&loc.path, &loc.uuid, true)?;
            if kind == "images" {
                tempfile::tempfile_in(loc.path.join("images"))?;
            }
        }
    }
    if !save {
        return Ok(public(old));
    }
    let result = Settings::modify(file, None, true, |s| {
        if s.library != expected || s.services.get(&id) != old {
            return Err("Library changed".into());
        }
        if let Some(p) = &next {
            s.services.insert(id, p.clone());
        } else {
            s.services.remove(&id);
        }
        Ok(())
    });
    let (unused, kept) = if result.is_ok() {
        (old, next.as_ref())
    } else {
        (next.as_ref(), old)
    };
    if let Some(unused) = unused.filter(|p| kept.is_none_or(|k| k.account != p.account)) {
        let _ = delete_generic_password(SERVICE, &unused.account);
    }
    result?;
    Ok(public(next.as_ref()))
}
#[tauri::command]
pub async fn service(
    app: tauri::AppHandle,
    request: Request,
) -> std::result::Result<Value, String> {
    background("service", move || configure(&config(&app)?, request)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn local_storage_keeps_saved_connections_inactive() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("settings.toml");
        let root = dir.path().join("library");
        std::fs::create_dir(&root)?;
        connect(&file, &root, true)?;
        let loc = Settings::read(&file)?.library.unwrap();
        for (kind, endpoint) in [
            ("images", "demo-cloud"),
            ("database", "libsql://example.org"),
        ] {
            let id = key(kind, Some(&loc))?;
            Settings::modify(&file, None, true, |s| {
                s.services.insert(
                    id.clone(),
                    serde_json::from_value(json!({
                        "endpoint":endpoint, "account":id
                    }))?,
                );
                Ok(())
            })?;
            assert!(profile(&file, kind)?.is_some());
            for action in ["save", "read", "save"] {
                let result = configure(
                    &file,
                    serde_json::from_value(json!({
                        "kind":kind,"expected":loc,"action":action,"remote":false,
                        "endpoint":"","secret":""
                    }))?,
                )?;
                assert_eq!(result, json!({"remote":false,"endpoint":endpoint}));
                assert!(profile(&file, kind)?.is_none());
                assert_eq!(Settings::read(&file)?.services[&id].account, id);
            }
        }
        let mut lib = Library::open_checked(&loc.path, &loc.uuid, false)?;
        remote::pull(&file, &mut lib)?;
        cloud::fetch(&file, &loc.path, &lib, "missing.webp")?;
        Ok(())
    }
    #[test]
    fn connection_view_excludes_credentials() {
        let profile = Profile {
            endpoint: "libsql://catalog.example.org".into(),
            account: "private-reference".into(),
            disabled: false,
        };
        assert_eq!(
            public(Some(&profile)),
            json!({"remote":true,"endpoint":profile.endpoint})
        );
        assert_eq!(public(None), json!({"remote":false,"endpoint":""}));
        assert!(api_rate("USD", "invalid/key").is_err());
    }

    #[test]
    fn unconfirmed_upload_does_not_create_settings() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("settings.toml");
        let request = serde_json::from_value(json!({
            "action":"save", "kind":"database", "remote":true,
            "endpoint":"libsql://catalog.example.org", "secret":"placeholder"
        }))?;
        assert_eq!(configure(&file, request).unwrap_err().to_string(), FAILURE);
        assert!(!file.exists());
        Ok(())
    }

    #[test]
    fn quote_requires_matching_currency_and_valid_ask() {
        let rows = json!([{"currency":"usd","ask":"41.1234"},{"currency":"eur","ask":45.3}]);
        assert_eq!(parse_rate(&rows, "USD"), Some(411234));
        assert_eq!(parse_rate(&rows, "EUR"), Some(453000));
        assert_eq!(
            parse_rate(&json!({"currency":"eur","ask":"NaN"}), "EUR"),
            None
        );
        assert_eq!(parse_rate(&rows[1], "USD"), None);
    }
    #[test]
    fn stale_connection_dialog_cannot_reconfigure_another_library() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("settings.toml");
        let first = dir.path().join("First");
        let second = dir.path().join("Second");
        for folder in [&first, &second] {
            std::fs::create_dir(folder)?;
        }
        connect(&file, &first, true)?;
        let old = Settings::read(&file)?.library.unwrap();
        connect(&file, &second, true)?;
        let current = Settings::read(&file)?.library.unwrap();
        let before = std::fs::read(&file)?;
        for kind in ["database", "images", "rates"] {
            let request = |location: &Location, action: &str| {
                serde_json::from_value(json!({
                    "kind":kind, "action":action, "remote":false, "endpoint":"", "secret":"", "expected":location
                }))
            };
            assert_eq!(
                configure(&file, request(&current, "read")?)?,
                json!({"remote":false,"endpoint":""})
            );
            for action in ["read", "save"] {
                assert_eq!(
                    configure(&file, request(&old, action)?)
                        .unwrap_err()
                        .to_string(),
                    "Library changed"
                );
                assert_eq!(std::fs::read(&file)?, before);
            }
        }
        Ok(())
    }
}
