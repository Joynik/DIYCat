//! libSQL holds the authoritative catalog. Use a conditional write so concurrent
//! changes cannot overwrite one another. Attachments stay in their own store.
use super::*;
use diycat_core::replica::{Publication, digest};
use std::io::Read;
const LIMIT: usize = 12 * 1024 * 1024;
const STALE: &str = "Remote catalog changed";
struct Database<'a> {
    url: String,
    token: &'a str,
}
impl<'a> Database<'a> {
    fn new(host: &str, token: &'a str) -> Result<Self> {
        let address = host
            .strip_prefix("libsql://")
            .or_else(|| host.strip_prefix("https://"))
            .ok_or(FAILURE)?;
        let mut url = reqwest::Url::parse(&format!("https://{address}")).map_err(|_| FAILURE)?;
        if url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
            || url.path() != "/"
        {
            return Err(FAILURE.into());
        }
        url.set_path("/v2/pipeline");
        Ok(Self {
            url: url.into(),
            token,
        })
    }
    fn execute(&self, sql: &str, args: &[&str]) -> Result<Value> {
        let params = args
            .iter()
            .map(|s| json!({"type":"text","value":s}))
            .collect::<Vec<_>>();
        let request = json!({"requests":[{"type":"execute","stmt":{"sql":sql,"args":params}},{"type":"close"}]});
        let response = client()?
            .post(&self.url)
            .bearer_auth(self.token)
            .json(&request)
            .send()
            .and_then(|r| r.error_for_status())
            .map_err(|_| FAILURE)?;
        let mut body = Vec::new();
        response
            .take((LIMIT * 3) as u64)
            .read_to_end(&mut body)
            .map_err(|_| FAILURE)?;
        let mut result: Value = serde_json::from_slice(&body).map_err(|_| FAILURE)?;
        let result = result
            .pointer_mut("/results/0/response/result")
            .ok_or(FAILURE)?
            .take();
        Ok(result)
    }
    fn read(&self, id: &str) -> Result<(String, String)> {
        let data = self.execute(
            "SELECT digest, catalog FROM diycat_catalogs WHERE uuid=?",
            &[id],
        )?;
        let hash = data["rows"][0][0]["value"].as_str().ok_or(FAILURE)?;
        let body = data["rows"][0][1]["value"].as_str().ok_or(FAILURE)?;
        if body.len() > LIMIT || digest(body) != hash {
            return Err(FAILURE.into());
        }
        Ok((hash.into(), body.into()))
    }
}
pub(super) fn connect(host: &str, token: &str, loc: &Location, save: bool) -> Result<()> {
    let db = Database::new(host, token)?;
    db.execute("SELECT 1", &[])?;
    if !save {
        return Ok(());
    }
    let mut lib = Library::open_checked(&loc.path, &loc.uuid, false)?;
    let data = lib.replica()?;
    if data.len() > LIMIT {
        return Err(FAILURE.into());
    }
    let hash = digest(&data);
    db.execute("CREATE TABLE IF NOT EXISTS diycat_catalogs(uuid TEXT PRIMARY KEY,digest TEXT NOT NULL,catalog TEXT NOT NULL)",&[])?;
    db.execute(
        "INSERT OR IGNORE INTO diycat_catalogs VALUES(?,?,?)",
        &[&loc.uuid, &hash, &data],
    )?;
    if db.read(&loc.uuid)?.0 != hash {
        return Err(STALE.into());
    }
    lib.commit_replica(host, &hash, &data, || Ok(()))
}
pub(crate) fn cleanup_digest(file: &Path, lib: &Library) -> Result<Option<String>> {
    let Some(p) = profile(file, "database")? else {
        return Ok(None);
    };
    let token = secret(&p)?;
    let (latest, _) = Database::new(&p.endpoint, &token)?.read(&lib.uuid()?)?;
    Ok(Some(latest))
}
pub(crate) fn pull(file: &Path, lib: &mut Library) -> Result<()> {
    let Some(p) = Settings::read(file)?
        .services
        .remove(&format!("database-{}", lib.storage_key()?))
    else {
        return Ok(());
    };
    let token = secret(&p)?;
    let (latest, data) = Database::new(&p.endpoint, &token)?.read(&lib.uuid()?)?;
    let local = digest(&lib.replica()?);
    if local == latest {
        return Ok(());
    }
    if lib.replica_base(&p.endpoint)?.as_ref() != Some(&local) {
        return Err(STALE.into());
    }
    lib.stage_replica(&data)?;
    lib.commit_replica(&p.endpoint, &local, &data, || Ok(()))
}
pub(crate) fn write<T>(
    file: &Path,
    lib: &mut Library,
    apply: impl FnOnce(&mut Library) -> Result<T>,
) -> Result<T> {
    let Some(p) = Settings::read(file)?
        .services
        .remove(&format!("database-{}", lib.storage_key()?))
    else {
        return apply(lib);
    };
    let data = lib.replica()?;
    let base = digest(&data);
    let token = secret(&p)?;
    let db = Database::new(&p.endpoint, &token)?;
    let id = lib.uuid()?;
    let mut stage = lib.stage_replica(&data)?;
    let result = apply(&mut stage)?;
    lib.publish_replica(&p.endpoint, &base, stage, |next| {
        if next.len() > LIMIT {
            return Err(FAILURE.into());
        }
        let response = db.execute(
            "UPDATE diycat_catalogs SET digest=?,catalog=? WHERE uuid=? AND digest=?",
            &[&digest(next), next, &id, &base],
        );
        match response.ok().and_then(|r| r["affected_row_count"].as_u64()) {
            Some(1) => Ok(Publication::Confirmed),
            Some(0) => Err(STALE.into()),
            _ => Ok(Publication::Unknown),
        }
    })?;
    Ok(result)
}
#[test]
fn endpoint_has_no_credentials_or_custom_path() {
    assert_eq!(
        Database::new("libsql://catalog.example.org", "x")
            .unwrap()
            .url,
        "https://catalog.example.org/v2/pipeline"
    );
    for url in [
        "https://token@example.org",
        "http://example.org",
        "https://example.org/?token=123",
        "https://example.org/path",
    ] {
        assert!(Database::new(url, "x").is_err());
    }
}
