use super::*;
use std::fs;

// Two small, distinct PNGs. Use bytes so the executable reads a real file.
const PNG: &[u8] = &[
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 10, 0, 0, 0, 4, 8, 2, 0,
    0, 0, 56, 90, 57, 154, 0, 0, 0, 16, 73, 68, 65, 84, 120, 156, 99, 96, 168, 248, 133, 15, 209,
    82, 26, 0, 218, 143, 57, 209, 5, 20, 60, 138, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];
const OTHER: &[u8] = &[
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 10, 0, 0, 0, 4, 8, 2, 0,
    0, 0, 56, 90, 57, 154, 0, 0, 0, 18, 73, 68, 65, 84, 120, 156, 99, 120, 182, 138, 1, 15, 194,
    39, 71, 177, 52, 0, 72, 77, 62, 129, 237, 245, 209, 188, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66,
    96, 130,
];

fn edit(agent: &Agent, cmd: &str) -> Result<Value> {
    let preview = agent.read(cmd)?;
    let saved = agent.confirm(cmd, &Value::Null, &preview)?;
    assert_eq!(saved["before"], preview["before"]);
    assert_eq!(saved["after"], preview["after"]);
    Ok(saved["after"].clone())
}

#[test]
fn component_photos_preview_reorder_reset_and_detach() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    let file = a.0.path().join("probe.png");
    fs::write(&file, PNG)?;
    let cmd = format!(
        "photos add component 1 --file {} --revision 1",
        file.display()
    );
    let preview = a.read(&cmd)?;
    assert_eq!(preview["before"]["photos"], json!([]));
    assert_eq!(preview["after"]["photos"][0]["position"], 1);
    assert_eq!(fs::read_dir(a.0.path().join("Library/images"))?.count(), 0);
    assert_eq!(a.read("history 1")?.as_array().unwrap().len(), 1);
    fs::write(&file, OTHER)?;
    assert!(a.confirm(&cmd, &Value::Null, &preview).is_err());
    fs::write(&file, PNG)?;
    let first = edit(&a, &cmd)?;
    assert_eq!(first, a.read("photos list component 1")?);
    assert!(a.read(&cmd).is_err());
    assert!(
        a.read(&cmd.replace("--revision 1", "--revision 2"))
            .is_err()
    );
    let key = first["photos"][0]["key"].clone();
    let crop = edit(
        &a,
        "photos crop component 1 1 --left 10 --top 0 --right 90 --bottom 100 --revision 2",
    )?;
    assert_eq!(crop["photos"][0]["crop"]["left"], 10);
    assert_eq!(crop["photos"][0]["key"], key);
    fs::write(&file, OTHER)?;
    edit(&a, &cmd.replace("--revision 1", "--revision 3"))?;
    let moved = edit(&a, "photos move component 1 2 1 --revision 4")?;
    assert_eq!(moved["photos"][1]["crop"]["left"], 10);
    assert_eq!(moved["photos"][1]["key"], key);
    assert!(moved["photos"][0]["crop"].is_null());
    assert_eq!(moved["photos"][0]["cover"], true);
    assert!(a.read("photos remove component 1 0 --revision 5").is_err());
    let reset = edit(&a, "photos reset component 1 2 --revision 5")?;
    assert!(reset["photos"][1]["crop"].is_null());
    let detached = edit(&a, "photos remove component 1 2 --revision 6")?;
    assert_eq!(detached["photos"].as_array().unwrap().len(), 1);
    assert!(
        a.0.path()
            .join("Library/images")
            .join(key.as_str().unwrap())
            .is_file()
    );
    assert_eq!(a.read("history 1")?.as_array().unwrap().len(), 7);
    a.read("restore 1 3 --revision 7")?;
    assert_eq!(a.read("photos list component 1")?["photos"], crop["photos"]);
    Ok(())
}

#[test]
fn project_photos_use_local_files_and_no_clobber_export() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    let project =
        a.add(json!({"kind":"project","name":"Kit","lines":[{"component":1,"quantity":3}]}))?;
    let id = project["id"].as_i64().unwrap();
    let file = a.0.path().join("user.png");
    let cmd = format!(
        "photos add project {id} --file {} --revision 1",
        file.display()
    );
    fs::write(&file, b"broken")?;
    assert!(a.read(&cmd).is_err());
    fs::write(&file, PNG)?;
    let link = a.0.path().join("symlink.png");
    std::os::unix::fs::symlink(&file, &link)?;
    assert!(a.read(&cmd.replace("user.png", "symlink.png")).is_err());
    let saved = edit(&a, &cmd)?;
    assert!(a.read("photos list project 1").is_err());
    assert_eq!(a.read("photos list component 1")?["photos"], json!([]));
    let crop =
        format!("photos crop project {id} 1 --left 0 --top 0 --right 50 --bottom 100 --revision 2");
    assert!(a.read(&crop.replace("--right 50", "--right 4")).is_err());
    edit(&a, &crop)?;
    let full = a.0.path().join("full.webp");
    let out = a.0.path().join("view.webp");
    let export = format!("photos export project {id} 1 --revision 3 --output");
    let key = saved["photos"][0]["key"].as_str().unwrap();
    let stored = fs::read(a.0.path().join("Library/images").join(key))?;
    assert!(
        a.read(&format!(
            "{export} {}/Library/new.webp",
            a.0.path().display()
        ))
        .is_err()
    );
    assert!(a.read(&format!("{export} {}", file.display())).is_err());
    a.read(&format!("{export} {} --uncropped", full.display()))?;
    assert_eq!(fs::read(&full)?, stored);
    a.read(&format!("{export} {}", out.display()))?;
    assert_ne!(fs::read(&out)?, stored);
    assert!(a.read(&format!("{export} {}", full.display())).is_err());
    assert_eq!(fs::read(&full)?, stored);
    assert_eq!(fs::read(file)?, PNG);
    let new = a.read(&format!("projects get {id}"))?;
    assert_eq!(new["lines"], project["lines"]);
    assert_eq!(new["revision"], 3);
    assert_eq!(a.read("stock list")?[0]["stock"], 0);
    Ok(())
}

#[test]
fn changed_document_blocks_photo_publication_and_cleans_staging() -> Result<()> {
    let a = Agent::start()?;
    let root = a.0.path().join("Library");
    let mut db = Library::open(&root)?;
    let original = db.save_entry(serde_json::from_value(json!({
        "id":-1,"revision":0,"kind":"project","name":"Kit",
        "documents":[{"key":"data:;base64,SGVsbG8=","name":"A.txt","size":5}]
    }))?)?;
    let file = a.0.path().join("source.png");
    fs::write(&file, PNG)?;
    let cmd = format!(
        "photos add project {} --revision 1 --file {}",
        original.id,
        file.display()
    );
    let plan = a.read(&cmd)?;
    let preview_key = plan["after"]["photos"][0]["key"].as_str().unwrap();
    let marker = root.join(format!(".diycat-import-{preview_key}"));
    assert!(!marker.exists());
    fs::write(
        root.join("attachments").join(&original.documents[0].key),
        b"HELLO",
    )?;
    assert!(a.confirm(&cmd, &Value::Null, &plan).is_err());
    assert_eq!(fs::read_dir(root.join("images"))?.count(), 0);
    assert!(!marker.exists());
    assert_eq!(db.record(original.id)?.revision, 1);
    Ok(())
}
