use super::*;
use std::fs;

fn commit(a: &Agent, cmd: &str, body: Value) -> Result<Value> {
    let p = a.call(cmd, &body)?;
    let saved = a.confirm(cmd, &body, &p)?;
    assert_eq!(saved["balances"], p["balances"]);
    Ok(saved)
}

#[test]
fn note_date_round_trips_and_invalid_changes_leave_it_intact() -> Result<()> {
    let a = Agent::start()?;
    let note = a.add(json!({"kind":"note","name":"Bench","notes":"Check","date":"2024-02-29"}))?;
    assert_eq!(note["date"], "2024-02-29");
    let cmd = "records update 1";
    let mut patch = json!({"kind":"note","revision":1,"date":"2025-02-29"});
    assert!(a.call(cmd, &patch).is_err());
    assert_eq!(a.read("records get 1")?, note);
    patch["date"] = json!("2025-02-28");
    commit(&a, cmd, patch)?;
    let saved = a.read("records get 1")?;
    assert_eq!(saved["date"], "2025-02-28");
    assert_eq!(saved["notes"], "Check");
    Ok(())
}

#[test]
fn notes_patch_reorder_and_guard_against_stale_removal() -> Result<()> {
    let a = Agent::start()?;
    a.add(json!({"kind":"note","name":"First","notes":"Text"}))?;
    a.add(json!({"kind":"note","name":"Second"}))?;
    let cmd = "records remove note 1 --revision 1";
    let deletion = a.read(cmd)?;
    assert_eq!(deletion["before"]["name"], "First");
    assert!(deletion["after"].is_null());
    let patch = json!({"kind":"note","revision":1,"notes":"Revised"});
    let n = commit(&a, "records update 1", patch)?;
    assert_eq!(n["after"]["name"], "First");
    assert!(a.confirm(cmd, &Value::Null, &deletion).is_err());
    assert_eq!(a.read("records get 1")?["notes"], "Revised");
    let order = "records order-notes";
    assert!(a.call(order, &json!([[2, 1]])).is_err());
    commit(&a, order, json!([[2, 1], [1, 2]]))?;
    assert_eq!(a.read("records get 1")?["noteOrder"], 2);
    let del = "records remove note 1 --revision 3";
    commit(&a, del, Value::Null)?;
    assert!(a.read(del).is_err());
    assert_eq!(a.read("records list note")?[0]["noteOrder"], 1);
    Ok(())
}

#[test]
fn expenses_and_removals_reconcile_exact_balances() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    a.add(json!({"kind":"purchase","name":"Order","date":"2026-05-01","status":"received","expectReceipt":true,"lines":[{"component":1,"quantity":4,"currency":"UAH","amount":30,"rate":10000}]}))?;
    a.add(json!({"kind":"project","name":"P"}))?;
    a.add(json!({"kind":"expense","name":"Build","project":3,"date":"2026-05-02","lines":[{"component":1,"quantity":1}]}))?;
    let receipt = "records remove purchase 2 --revision 1";
    for cmd in [
        receipt,
        "records remove component 1 --revision 1",
        "records remove project 3 --revision 1",
        "records remove category 1 --revision 1",
        "records remove note 4 --revision 1",
    ] {
        assert!(a.read(cmd).is_err());
    }
    let cmd = "records update 4";
    let mut body = json!({"kind":"expense","revision":1,"lines":[{"component":1,"quantity":5}]});
    assert!(a.call(cmd, &body).is_err());
    body["lines"][0]["quantity"] = json!(3);
    let p = a.call(cmd, &body)?;
    assert_eq!(p["balances"], json!([{"component":1,"before":3,"after":1}]));
    assert_eq!(a.read("get 1")?["stock"], 3);
    a.confirm(cmd, &body, &p)?;
    assert_eq!(a.read("get 1")?["stock"], 1);
    let restored = commit(&a, "records remove expense 4 --revision 2", Value::Null)?;
    assert_eq!(
        restored["balances"],
        json!([{"component":1,"before":1,"after":4}])
    );
    assert_eq!(a.read("get 1")?["stock"], 4);
    let undo = commit(&a, receipt, Value::Null)?;
    assert_eq!(undo["balances"][0]["after"], 0);
    for cmd in [
        "records remove project 3 --revision 1",
        "records remove component 1 --revision 1",
        "records remove category 1 --revision 1",
    ] {
        commit(&a, cmd, Value::Null)?;
    }
    assert_eq!(a.read("stock list")?, json!([]));
    assert!(a.read("get 1").is_err());
    assert_eq!(a.read("categories")?, json!({}));
    Ok(())
}

#[test]
fn attach_export_and_detach_verify_revision_bytes_and_owner() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    a.add(json!({"kind":"project","name":"Kit"}))?;
    let file = a.0.path().join("manual.txt");
    let dest = a.0.path().join("out.txt");
    let add = format!(
        "documents add component 1 --revision 1 --file {}",
        file.display()
    );
    fs::write(&file, "abc")?;
    let p = a.read(&add)?;
    assert_eq!(p["after"]["documents"][0]["size"], 3);
    assert_eq!(
        fs::read_dir(a.0.path().join("Library/attachments"))?.count(),
        0
    );
    assert_eq!(
        a.read("documents list component 1")?["documents"],
        json!([])
    );
    fs::write(&file, "xyz")?;
    assert!(a.confirm(&add, &Value::Null, &p).is_err());
    fs::write(&file, "abc")?;
    a.confirm(&add, &Value::Null, &p)?;
    assert!(a.read(&add.replace("revision 1", "revision 2")).is_err());
    let project = add.replace("component 1", "project 2");
    commit(&a, &project, Value::Null)?;
    assert_eq!(
        a.read("projects get 2")?["documents"][0]["name"],
        "manual.txt"
    );
    let export = format!(
        "documents export project 2 1 --revision 2 --output {}",
        dest.display()
    );
    assert!(a.read(&export.replace("revision 2", "revision 1")).is_err());
    assert!(
        a.read(&export.replace("out.txt", "Library/out.txt"))
            .is_err()
    );
    assert!(
        a.read("documents remove component 1 0 --revision 2")
            .is_err()
    );
    commit(
        &a,
        "documents remove component 1 1 --revision 2",
        Value::Null,
    )?;
    assert_eq!(
        a.read("documents list component 1")?["documents"],
        json!([])
    );
    a.read(&export)?;
    assert_eq!(fs::read(&dest)?, b"abc");
    assert!(a.read(&export).is_err());
    assert_eq!(a.read("history 1")?.as_array().unwrap().len(), 3);
    Ok(())
}

#[test]
fn settings_are_partial_private_and_bound_to_the_review() -> Result<()> {
    let a = Agent::start()?;
    let before = a.read("settings get")?;
    let cmd = "settings update";
    let patch = json!({"interface":{"lang":"uk","dark":true,"currency":"EUR","usd":420000},"backup":{"policy":{"hour":11,"keep":7,"daily":true},"folder":a.0.path()}});
    let p = a.call(cmd, &patch)?;
    assert_eq!(a.read("settings get")?, before);
    assert!(p.get("personalFields").is_none());
    let newer = json!({"interface":{"compact":true}});
    commit(&a, cmd, newer)?;
    assert!(a.confirm(cmd, &patch, &p).is_err());
    commit(&a, cmd, patch)?;
    let after = a.read("settings get")?;
    assert_eq!(after["interface"]["lang"], "uk");
    assert_eq!(after["interface"]["compact"], true);
    assert_eq!(after["backup"]["policy"]["keep"], 7);
    assert_eq!(after["backup"]["policy"]["startup"], true);
    assert!(after.get("hasAvatar").is_none());
    assert!(a.read("settings get --personal").is_err());
    for key in ["first", "last", "email", "avatar"] {
        assert!(after["interface"].get(key).is_none());
        assert!(a.call(cmd, &json!({"interface":{(key):"demo"}})).is_err());
    }
    for v in [
        json!({"library":null}),
        json!({"interface":{"email":"bad"}}),
        json!({"interface":{"dark":null}}),
        json!({"interface":{"lang":"fr"}}),
        json!({"backup":{"policy":{"keep":0}}}),
        json!({"backup":{"folder":a.0.path().join("Library")}}),
        json!({"backup":{"files":[]}}),
    ] {
        assert!(a.call(cmd, &v).is_err());
    }
    assert_eq!(after, a.read("settings get")?);
    assert_eq!(a.read("stock list")?, json!([]));
    Ok(())
}

#[test]
fn independent_library_folders_survive_switching() -> Result<()> {
    let a = Agent::start()?;
    let dir = a.0.path().join(".config/diycat");
    let first = a.read("libraries list")?["active"].clone();
    assert_eq!(
        first["path"],
        json!(a.0.path().join("Library").canonicalize()?)
    );
    assert!(dir.join("settings.toml").is_file());
    a.board()?;
    let second = a.0.path().join("Other");
    let dest = a.0.path().join("Destination");
    fs::create_dir(&second)?;
    fs::create_dir(&dest)?;
    let run = |action: &str, path: &str| {
        commit(
            &a,
            &format!("libraries {action} --directory {path}"),
            Value::Null,
        )
    };
    let create = format!("libraries create --directory {}", second.display());
    let p = a.read(&create)?;
    assert_eq!(fs::read_dir(&second)?.count(), 0);
    a.confirm(&create, &Value::Null, &p)?;
    assert_eq!(a.read("stock list")?, json!([]));
    let other = a.read("libraries list")?["active"].clone();
    assert_ne!(first["uuid"], other["uuid"]);
    run("switch", first["path"].as_str().unwrap())?;
    assert_eq!(a.read("get 1")?["name"], "Board");
    run("relocate", dest.to_str().unwrap())?;
    let moved = a.read("libraries list")?["active"].clone();
    assert_ne!(first["path"], moved["path"]);
    assert_eq!(first["uuid"], moved["uuid"]);
    assert_eq!(a.read("get 1")?["name"], "Board");
    run("forget", first["path"].as_str().unwrap())?;
    assert!(a.0.path().join("Library/catalog.sqlite3").exists());
    run("open", first["path"].as_str().unwrap())?;
    fs::rename(&second, a.0.path().join("Offline"))?;
    assert!(run("switch", second.to_str().unwrap()).is_err());
    assert_eq!(a.read("libraries list")?["active"], first);
    assert!(dir.join("settings.toml").is_file());
    Ok(())
}

#[test]
fn settings_explain_invalid_currency_and_avatar_without_exposing_values() -> Result<()> {
    let a = Agent::start()?;
    for (key, bad) in [
        ("currency", "bogus"),
        ("avatar", "data:image/png;base64,AAAA"),
    ] {
        let error = a
            .call("settings update", &json!({"interface":{(key):bad}}))
            .unwrap_err()
            .to_string();
        assert!(
            error.contains(if key == "avatar" {
                "Unknown or empty setting"
            } else {
                key
            }) && !error.contains(bad),
            "{key} validation"
        );
    }
    Ok(())
}

#[test]
fn closed_output_returns_a_controlled_error_without_replaying_a_write() -> Result<()> {
    let a = Agent::start()?;
    let mut child = Command::new(env!("CARGO_BIN_EXE_diycat"))
        .env("HOME", a.0.path())
        .args(["records", "create"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    drop(child.stdout.take());
    child
        .stdin
        .take()
        .unwrap()
        .write_all(br#"{"kind":"note","name":"Sample"}"#)?;
    let result = child.wait_with_output()?;
    assert_eq!(result.status.code(), Some(1));
    let response: Value = serde_json::from_slice(&result.stderr)?;
    assert!(response["error"].as_str().unwrap().contains("output"));
    assert_eq!(a.read("records list note")?, json!([]));
    Ok(())
}

#[test]
fn pinned_cli_and_override_do_not_switch_desktop_or_each_other() -> Result<()> {
    let a = Agent::start()?;
    let first = a.read("libraries current")?;
    let path = first["path"].as_str().unwrap();
    a.board()?;
    let pin = format!("libraries set-default --directory {path}");
    let preview = a.read(&pin)?;
    assert_eq!(a.read("libraries list")?["default"], Value::Null);
    a.confirm(&pin, &Value::Null, &preview)?;
    let other = a.0.path().join("Other");
    fs::create_dir(&other)?;
    let second = other.canonicalize()?.display().to_string();
    commit(
        &a,
        &format!("libraries create --directory {second}"),
        Value::Null,
    )?;
    let state = a.read("libraries list")?;
    assert_eq!(state["active"]["path"], second);
    assert_eq!(state["default"], first);
    assert_eq!(a.read("libraries current")?, first);
    assert_eq!(a.read("get 1")?["name"], "Board");
    let flag = format!("--library {second}");
    assert_eq!(
        a.read(&format!("{flag} libraries current"))?,
        state["active"]
    );
    assert_eq!(a.read(&format!("stock list {flag}"))?, json!([]));
    let body = json!({"kind":"note","name":"Second only"});
    let create = format!("{flag} records create");
    let pending = a.call(&create, &body)?;
    assert!(a.confirm("records create", &body, &pending).is_err());
    let saved = a.confirm(&create, &body, &pending)?;
    assert_eq!(saved["after"]["name"], "Second only");
    assert_eq!(
        a.read(&format!("{flag} records list note"))?[0]["name"],
        "Second only"
    );
    assert_eq!(a.read("records list note")?, json!([]));
    assert!(a.read("stock list --library relative").is_err());
    assert!(
        a.read(&format!("libraries forget --directory {path}"))
            .is_err()
    );
    assert!(a.read(&format!("{flag} settings get")).is_err());
    assert!(a.read(&format!("{flag} libraries clear-default")).is_err());
    assert_eq!(state, a.read("libraries list")?);
    fs::rename(path, a.0.path().join("Detached"))?;
    assert!(a.read("libraries current").is_err());
    assert!(a.read("stock list").is_err());
    assert_eq!(a.read(&format!("{flag} stock list"))?, json!([]));
    fs::create_dir(path)?;
    assert!(
        a.read(&format!("libraries create --directory {path}"))
            .is_err()
    );
    assert!(fs::read_dir(path)?.next().is_none());
    Library::create(std::path::Path::new(path))?;
    assert!(a.read("stock list").is_err());
    assert!(a.read(&format!("--library {path} stock list")).is_err());
    commit(&a, "libraries clear-default", Value::Null)?;
    assert_eq!(a.read("libraries current")?, state["active"]);
    Ok(())
}

#[test]
fn relocation_updates_a_matching_pin_and_one_off_folders_stay_private() -> Result<()> {
    let a = Agent::start()?;
    let home = a.0.path().canonicalize()?;
    let first = a.read("libraries current")?;
    let path = first["path"].as_str().unwrap();
    commit(
        &a,
        &format!("libraries set-default --directory {path}"),
        Value::Null,
    )?;
    let dest = home.join("Destination");
    fs::create_dir(&dest)?;
    commit(
        &a,
        &format!("libraries relocate --directory {}", dest.display()),
        Value::Null,
    )?;
    let state = a.read("libraries list")?;
    assert_eq!(state["default"], state["active"]);
    assert_ne!(state["default"]["path"], first["path"]);
    assert_eq!(state["default"]["uuid"], first["uuid"]);
    let private = home.join("Other");
    fs::create_dir(&private)?;
    let id = Library::create(&private)?.uuid()?;
    let flag = format!("--library {}", private.display());
    assert_eq!(a.read(&format!("{flag} libraries current"))?["uuid"], id);
    commit(
        &a,
        &format!("records create {flag}"),
        json!({"kind":"project","name":"Unused"}),
    )?;
    assert_eq!(
        a.read(&format!("{flag} documents list project 1"))?["documents"],
        json!([])
    );
    assert!(a.read("documents list project 1").is_err());
    assert!(a.read(&format!("{flag} photos list project 1")).is_ok());
    assert_eq!(a.read("libraries list")?, state);
    Ok(())
}

#[test]
fn concurrent_confirmation_posts_a_receipt_once() -> Result<()> {
    let agent = Agent::start()?;
    agent.board()?;
    let body = json!({
        "kind":"purchase", "name":"Shipment", "date":"2026-05-09",
        "status":"received", "expectReceipt":true,
        "lines":[{"component":1,"quantity":7,"currency":"UAH","rate":10000,"amount":55}]
    });
    let cmd = "records create";
    let preview = agent.call(cmd, &body)?;
    let barrier = std::sync::Barrier::new(2);
    let submit = || {
        barrier.wait();
        agent
            .confirm(cmd, &body, &preview)
            .map_err(|error| error.to_string())
    };
    let replies = std::thread::scope(|scope| {
        let other = scope.spawn(submit);
        [submit(), other.join().unwrap()]
    });
    assert_eq!(
        replies.iter().filter(|r| r.is_ok()).count(),
        1,
        "{replies:?}"
    );
    assert_eq!(agent.read("get 1")?["stock"], 7);
    let orders = agent.read("records list purchase")?;
    assert_eq!(orders.as_array().unwrap().len(), 1);
    assert_eq!(orders[0]["name"], "Shipment");
    Ok(())
}
