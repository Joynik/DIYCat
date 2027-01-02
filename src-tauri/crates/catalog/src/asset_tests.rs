use super::*;
use serde_json::json;

const PHOTO: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4HiEGAAMfATYRArJ4AAAAAElFTkSuQmCC";
fn draft() -> serde_json::Value {
    let mut part = json!(Part {
        id: -1,
        name: "Board".into(),
        category: "Boards".into(),
        ..Part::default()
    });
    part["photos"] = json!([PHOTO]);
    part["crops"] = json!([{"left":10,"top":5,"right":90,"bottom":95}]);
    part["documents"] = json!([{"name":"Схема.txt","size":5,"key":"data:;base64,SGVsbG8="}]);
    part
}

#[test]
fn asset_roundtrip_and_validation() -> Result<()> {
    let folder = tempfile::tempdir()?;
    let mut lib = Library::create(folder.path())?;
    let mut bad = draft();
    bad["crops"][0]["right"] = json!(5);
    assert!(lib.save_card(serde_json::from_value(bad)?).is_err());
    let part = lib.save_card(serde_json::from_value(draft())?)?;
    let saved = json!(part);
    assert_eq!(saved["crops"], draft()["crops"]);
    assert_eq!(saved["documents"][0]["name"], "Схема.txt");
    assert!(
        !saved["documents"][0]["key"]
            .as_str()
            .unwrap()
            .starts_with("data:")
    );
    Ok(())
}

#[test]
fn retained_files_recover_and_restore() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut card = lib.save_card(serde_json::from_value(draft())?)?;
    let doc = card.documents[0].clone();
    let file = root.path().join("attachments").join(&doc.key);
    let marker = root.path().join(format!(".diycat-import-{}", doc.key));
    fs::hard_link(&file, &marker)?;
    let photos = card.photos.clone();
    card.documents.clear();
    card.crops.clear();
    let current = lib.save_card(card)?;
    assert_eq!(current.photos, photos);
    drop(lib);
    let lib = Library::open(root.path())?;
    assert!(!marker.exists() && file.exists());
    let out = tempfile::tempdir()?;
    let zip = lib.archive(out.path())?;
    let restored = Library::open(&archive::restore(&zip, out.path())?)?;
    let versions = restored.history_page(current.id, current.revision)?;
    assert_eq!(versions.len(), 2);
    assert!(versions[0].crops.is_empty());
    assert_eq!(json!(versions[1].crops), draft()["crops"]);
    let copy = out.path().join("copy.txt");
    restored.export_document(&versions[1].documents[0], &copy)?;
    assert_eq!(fs::read(&copy)?, b"Hello");
    assert!(restored.export_document(&doc, &copy).is_err());
    assert!(
        restored
            .export_document(&doc, &out.path().join("copy.app"))
            .is_err()
    );
    fs::write(&file, b"HELLO")?;
    assert!(lib.archive(out.path()).is_err());
    fs::remove_file(&file)?;
    assert!(lib.archive(out.path()).is_err());
    Ok(())
}

#[test]
fn project_files_validate_and_roll_back() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut row = json!({"kind":"project","name":"Lab","revision":0,"id":-1,
        "photos":[PHOTO],"crops":draft()["crops"],"documents":[
        {"key":"data:;base64,JVBERi0xLjQK","size":9,"name":"Board.PDF"},
        {"key":"data:;base64,AA==","size":1,"name":"bad.txt"}]});
    assert!(
        lib.save_entry(serde_json::from_value(row.clone())?)
            .is_err()
    );
    for dir in ["images", "datasheets", "attachments"] {
        assert_eq!(root.path().join(dir).read_dir()?.count(), 0);
    }
    row["documents"].as_array_mut().unwrap().pop();
    for name in ["../a.pdf", "bad.app", "a.txt"] {
        let mut bad = row.clone();
        bad["documents"][0]["name"] = json!(name);
        assert!(lib.save_entry(serde_json::from_value(bad)?).is_err());
    }
    let project = lib.save_entry(serde_json::from_value(row)?)?;
    let out = tempfile::tempdir()?;
    let zip = lib.archive(out.path())?;
    let restored = Library::open(&archive::restore(&zip, out.path())?)?;
    let saved = &restored.entries()?[0];
    assert_eq!(json!(saved.documents), json!(project.documents));
    assert_eq!(json!(saved.crops), draft()["crops"]);
    let path = root
        .path()
        .join("datasheets")
        .join(&project.documents[0].key);
    fs::remove_file(&path)?;
    assert!(lib.archive(out.path()).is_err());
    Ok(())
}

#[test]
fn history_is_bounded_with_overlapping_comparison_row() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut card = Part {
        id: -1,
        name: "Part".into(),
        category: "Kit".into(),
        ..Part::default()
    };
    for i in 1..=24 {
        card.notes = i.to_string();
        card = lib.save_card(card)?;
    }
    let rows = lib.history_page(card.id, 24)?;
    assert_eq!(rows.len(), 21);
    assert_eq!(rows[20].notes, "4");
    assert_eq!(lib.history_page(card.id, 4)?.len(), 4);
    assert!(lib.history_page(card.id, 25).is_err());
    Ok(())
}

#[test]
fn crop_precedes_downsampling_and_never_overwrites_the_image() -> Result<()> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let pixels = image::RgbImage::from_fn(800, 400, |x, _| {
        if x < 400 {
            image::Rgb([10, 20, 30])
        } else {
            image::Rgb([40, 50, 60])
        }
    });
    let mut png = std::io::Cursor::new(vec![]);
    pixels.write_to(&mut png, image::ImageFormat::Png)?;
    let mut row = draft();
    row["photos"] = json!([format!(
        "data:image/png;base64,{}",
        STANDARD.encode(png.into_inner())
    )]);
    row["crops"] = json!([{"left":50,"top":25,"right":75,"bottom":50}]);
    let card = lib.save_card(serde_json::from_value(row)?)?;
    let key = &card.photos[0];
    let decode = |uri: String| {
        image::load_from_memory(&STANDARD.decode(uri.split_once(',').unwrap().1).unwrap())
            .unwrap()
            .to_rgb8()
    };
    let crop = decode(lib.cropped_thumbnail(key, card.crops[0].as_ref().unwrap())?);
    assert_eq!(crop.dimensions(), (200, 100));
    assert_eq!(crop.get_pixel(0, 0).0, [40, 50, 60]);
    assert_eq!(decode(lib.photo(key, true)?).dimensions(), (320, 160));
    assert_eq!(decode(lib.photo(key, false)?).dimensions(), (800, 400));
    Ok(())
}

#[test]
fn reattaching_the_same_image_preserves_its_crop() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut part = lib.save_card(serde_json::from_value(draft())?)?;
    part.photos.push(PHOTO.into());
    part.crops.push(None);
    let updated = lib.save_card(part)?;
    assert_eq!(updated.photos.len(), 1);
    assert_eq!(json!(updated.crops), draft()["crops"]);
    Ok(())
}

#[test]
fn reopening_during_remote_publication_keeps_files_until_the_outcome_is_known() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut live = Library::create(root.path())?;
    let original = live.replica()?;
    let mut stage = live.stage_replica(&original)?;
    let saved = stage.save_card(serde_json::from_value(draft())?)?;
    let image = root.path().join("images").join(&saved.photos[0]);
    let doc = root
        .path()
        .join("attachments")
        .join(&saved.documents[0].key);
    drop(Library::open(root.path())?);
    assert!(image.is_file() && doc.is_file());
    let result = live.publish_replica("lab", &replica::digest(&original), stage, |_| {
        Err("conflict".into())
    });
    assert!(result.is_err());
    assert!(!image.exists() && !doc.exists());
    Ok(())
}

#[test]
fn media_inspection_includes_attachments_retained_in_history() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let mut saved = lib.save_card(serde_json::from_value(draft())?)?;
    let doc = saved.documents.remove(0);
    lib.save_card(saved)?;
    fs::remove_file(root.path().join("attachments").join(&doc.key))?;
    let report = lib.inspect_media(None)?;
    assert_eq!(report.broken, [doc.key]);
    assert_eq!(report.referenced, 2);
    assert!(lib.inspect_media(Some(&[])).is_err());
    Ok(())
}

#[test]
fn remote_import_rejects_an_invalid_document_key_without_reading_local_files() -> Result<()> {
    let root = tempfile::tempdir()?;
    let mut lib = Library::create(root.path())?;
    let saved = lib.save_card(serde_json::from_value(draft())?)?;
    let bad_photo = lib.replica()?.replace(&saved.photos[0], "bad.webp");
    assert!(lib.stage_replica(&bad_photo).is_err());
    let invalid = lib.replica()?.replace(&saved.documents[0].key, "bad.txt");
    assert!(lib.stage_replica(&invalid).is_err());
    Ok(())
}
