use super::*;
use diycat_core::replica::digest;
use std::io::Read;
fn config<'a>(cloud: &str, credentials: &'a str) -> Result<(String, &'a str, &'a str)> {
    let (key, password) = credentials.split_once(':').ok_or(FAILURE)?;
    if cloud.is_empty()
        || !cloud
            .bytes()
            .all(|v| v.is_ascii_alphanumeric() || matches!(v, b'_' | b'-'))
        || key.is_empty()
        || password.is_empty()
    {
        return Err(FAILURE.into());
    }
    Ok((
        format!("https://api.cloudinary.com/v1_1/{cloud}"),
        key,
        password,
    ))
}
pub(super) fn check(cloud: &str, credentials: &str) -> Result<()> {
    let (url, key, password) = config(cloud, credentials)?;
    let data = client()?
        .get(format!("{url}/ping"))
        .basic_auth(key, Some(password))
        .send()
        .and_then(|r| r.error_for_status()?.json::<Value>())
        .map_err(|_| FAILURE)?;
    if data["status"] != "ok" {
        return Err(FAILURE.into());
    }
    Ok(())
}
fn transfer(p: &Profile, name: &str, upload: Option<String>) -> Result<Vec<u8>> {
    let token = secret(p)?;
    let (url, key, password) = config(&p.endpoint, &token)?;
    let hash = name.strip_suffix(".webp").ok_or(FAILURE)?;
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(FAILURE.into());
    }
    let id = format!("diycat/{hash}");
    let mut fields = std::collections::BTreeMap::from([
        ("public_id", id.clone()),
        ("type", "authenticated".to_owned()),
        (
            "timestamp",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)?
                .as_secs()
                .to_string(),
        ),
    ]);
    if upload.is_some() {
        fields.insert("overwrite", "false".into());
    } else {
        fields.insert("format", "webp".into());
    }
    let message = fields
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&");
    fields.insert("signature", digest(&format!("{message}{password}")));
    fields.insert("api_key", key.into());
    let http = client()?;
    if let Some(data) = upload {
        fields.insert("file", data);
        let result = http
            .post(format!("{url}/image/upload"))
            .form(&fields)
            .send()
            .and_then(|r| r.error_for_status()?.json::<Value>())
            .map_err(|_| FAILURE)?;
        if result["public_id"] != id {
            return Err(FAILURE.into());
        }
        return Ok(vec![]);
    }
    let response = http
        .get(format!("{url}/image/download"))
        .query(&fields)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|_| FAILURE)?;
    let mut bytes = Vec::new();
    response
        .take(36 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| FAILURE)?;
    Ok(bytes)
}
pub(crate) fn upload(file: &Path, photos: &[String]) -> Result<()> {
    if !photos.iter().any(|s| s.starts_with("data:")) {
        return Ok(());
    }
    if let Some(profile) = profile(file, "images")? {
        for data in photos.iter().filter(|s| s.starts_with("data:")) {
            let (name, encoded) = Library::prepare_cloud_photo(data)?;
            transfer(&profile, &name, Some(encoded))?;
        }
    }
    Ok(())
}
pub(crate) fn fetch(file: &Path, root: &Path, library: &Library, name: &str) -> Result<()> {
    let Some(profile) = Settings::read(file)?
        .services
        .remove(&format!("images-{}", library.storage_key()?))
    else {
        return Ok(());
    };
    cache_download(file, root, library, name, || transfer(&profile, name, None))
}
fn cache_download(
    file: &Path,
    root: &Path,
    library: &Library,
    name: &str,
    download: impl FnOnce() -> Result<Vec<u8>>,
) -> Result<()> {
    let bytes = download()?;
    let _guard = backup::wait_for_writer(file)?;
    if Settings::read(file)?.library
        != Some(Location {
            path: root.to_owned(),
            uuid: library.uuid()?,
        })
    {
        return Err("Library changed".into());
    }
    library.cache_cloud_photo(name, &bytes)
}

#[test]
fn photo_download_allows_writes_and_checks_the_destination_again() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let file = dir.path().join("settings.toml");
    let root = dir.path().join("lab");
    std::fs::create_dir(&root)?;
    let lib = Library::create(&root)?;
    let location = Location {
        path: root.clone(),
        uuid: lib.uuid()?,
    };
    Settings::update(&file, |s| s.library = Some(location))?;
    let error = cache_download(&file, &root, &lib, "image.webp", || {
        let _write = backup::lock(&file)?;
        Settings::update(&file, |s| s.library = None)?;
        Ok(vec![])
    })
    .unwrap_err();
    assert_eq!(error.to_string(), "Library changed");
    Ok(())
}

#[test]
fn cloud_credentials_must_have_both_parts_and_a_single_cloud_name() -> Result<()> {
    let (url, key, password) = config("shop-1_lab", "client:sample")?;
    assert_eq!(url, "https://api.cloudinary.com/v1_1/shop-1_lab");
    assert_eq!((key, password), ("client", "sample"));
    for (cloud, credentials) in [
        ("", "client:sample"),
        ("shop/other", "client:sample"),
        ("shop?token=other", "client:sample"),
        ("shop", "sample"),
        ("shop", ":sample"),
        ("shop", "client:"),
    ] {
        assert_eq!(config(cloud, credentials).unwrap_err().to_string(), FAILURE);
    }
    Ok(())
}
