//! Exercise the bundled command line, including its argument parser, with an isolated HOME.
use diycat_core::{Library, Result};
use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
};

struct Agent(tempfile::TempDir);
impl Agent {
    fn start() -> Result<Self> {
        let home = tempfile::tempdir()?;
        let dir = home.path().join("Library");
        std::fs::create_dir(&dir)?;
        let db = Library::create(&dir)?;
        let settings = home.path().join(".config/diycat");
        std::fs::create_dir_all(&settings)?;
        std::fs::write(
            settings.join("settings.toml"),
            toml::to_string(&json!({"library":{"path":dir.canonicalize()?,"uuid":db.uuid()?}}))?,
        )?;
        Ok(Self(home))
    }

    fn call(&self, args: &str, body: &Value) -> Result<Value> {
        assert!(!args.is_empty());
        let mut proc = Command::new(env!("CARGO_BIN_EXE_diycat"))
            .env("HOME", self.0.path())
            .args(args.split_whitespace())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("start the bundled CLI");
        if !body.is_null() {
            proc.stdin
                .take()
                .unwrap()
                .write_all(body.to_string().as_bytes())
                .expect("write request");
        }
        let out = proc.wait_with_output().expect("collect CLI output");
        if out.status.success() {
            return Ok(serde_json::from_slice(&out.stdout).expect("success must return JSON"));
        }
        assert!(
            out.stdout.is_empty(),
            "failed command emitted a success payload"
        );
        let message = String::from_utf8(out.stderr).expect("CLI error must be UTF-8");
        match out.status.code() {
            Some(1) => {
                let body: Value =
                    serde_json::from_str(&message).expect("application error must be JSON");
                assert!(body["error"].as_str().is_some_and(|s| !s.trim().is_empty()));
            }
            Some(2) => assert!(
                message.starts_with("error:"),
                "unexpected argument error: {message}"
            ),
            _ => panic!("unexpected CLI exit: {}: {message}", out.status),
        }
        Err(message.into())
    }
    fn read(&self, args: &str) -> Result<Value> {
        self.call(args, &Value::Null)
    }
    fn add(&self, body: Value) -> Result<Value> {
        let preview = self.call("records create", &body)?;
        assert_eq!(preview["dryRun"], true);
        let cmd = format!(
            "records create --confirm {}",
            preview["token"].as_str().unwrap()
        );
        let saved = self.call(&cmd, &body)?;
        assert_eq!(saved["dryRun"], false);
        assert_eq!(saved["balances"], preview["balances"]);
        assert_eq!(
            self.read(&format!("records get {}", saved["after"]["id"]))?,
            saved["after"]
        );
        Ok(saved["after"].clone())
    }
}

#[test]
fn agent_checks_an_order_before_posting_and_reconciles_expenses() -> Result<()> {
    let a = Agent::start()?;
    let root = a.add(json!({"kind":"category","name":"Lab","fields":["Type"]}))?;
    a.add(json!({"kind":"category","name":"Sensors","parent":root["id"]}))?;
    assert_eq!(a.read("categories")?["Sensors"], json!(["Type"]));
    assert_eq!(a.read("search Probe")?, json!([]));
    let card = json!({"category":"Sensors","name":"Probe","values":{"Type":"Test"}});
    assert_eq!(a.call("create --dry-run", &card)?["after"]["name"], "Probe");
    let id = a.call("create", &card)?["id"].clone();
    assert_eq!(a.read(&format!("get {id}"))?["values"], card["values"]);
    a.add(json!({"kind":"reference","name":"purchases","fields":["arrived","waiting"],"receipts":["arrived"]}))?;
    let line = json!({"component":id,"quantity":5,"amount":128,"rate":10000,"currency":"UAH","delivery":"Old carrier"});
    let mut order = json!({"kind":"purchase","name":"Order","group":"Old store","date":"2024-02-29","lines":[line],"status":"arrived","expectReceipt":false});
    assert!(
        a.call("records create", &order)
            .unwrap_err()
            .to_string()
            .contains("Receipt mismatch")
    );
    order["expectReceipt"] = json!(true);
    let preview = a.call("records create", &order)?;
    assert_eq!(
        preview["balances"],
        json!([{"component":id,"before":0,"after":5}])
    );
    assert_eq!(a.read("records list purchase")?, json!([]));
    assert_eq!(a.read("stock list")?[0]["stock"], 0);
    let cmd = format!(
        "records create --confirm {}",
        preview["token"].as_str().unwrap()
    );
    let mut changed = order.clone();
    changed["lines"][0]["quantity"] = json!(8);
    assert!(a.call(&cmd, &changed).is_err());
    assert_eq!(a.read("records list purchase")?, json!([]));
    assert_eq!(a.read("stock list")?[0]["stock"], 0);
    let saved = a.call(&cmd, &order)?;
    assert!(a.call(&cmd, &order).is_err());
    assert_eq!(
        a.read("records list purchase")?.as_array().unwrap().len(),
        1
    );
    assert_eq!(a.read("stock list")?[0]["stock"], 5);
    let record = a.read(&format!("records get {}", saved["after"]["id"]))?;
    assert_eq!(record["group"], "Old store");
    assert_eq!(record["lines"][0]["delivery"], "Old carrier");
    order["expectReceipt"] = json!(false);
    order["status"] = json!("waiting");
    a.add(order)?;
    let lines = json!([{"component":id,"quantity":2}]);
    let plan = a.add(json!({"kind":"project","name":"Kit","lines":lines}))?;
    assert_eq!(a.read("stock list")?[0]["stock"], 5);
    let expense = json!({"kind":"expense","name":"First build","project":plan["id"],"date":"2024-03-01","lines":lines});
    a.add(expense.clone())?;
    assert_eq!(a.read("stock list")?[0]["stock"], 3);
    let mut excess = expense;
    excess["lines"][0]["quantity"] = json!(4);
    assert!(a.call("records create", &excess).is_err());
    assert_eq!(a.read("stock list")?[0]["stock"], 3);
    Ok(())
}

#[test]
fn agent_rejects_unsafe_fields_and_changed_destinations() -> Result<()> {
    let a = Agent::start()?;
    let b = Agent::start()?;
    let note = json!({"kind":"note","name":"Trial","notes":"Synthetic"});
    let token = a.call("records create", &note)?["token"]
        .as_str()
        .unwrap()
        .to_owned();
    let cmd = format!("records create --confirm {token}");
    assert!(b.call(&cmd, &note).is_err());
    assert_eq!(b.read("records list note")?, json!([]));
    for invalid in [
        json!({"kind":"category","id":12,"name":"Extra"}),
        json!({"kind":"project","name":"P","photos":["a.webp"]}),
        json!({"kind":"purchase","name":"X","status":"received","date":"2024-01-01"}),
        json!({"kind":"purchase","name":"X","status":"received","expectReceipt":true}),
        json!({"kind":"purchase","name":"X","status":"received","date":"2024-01-01","expectReceipt":true,"lines":[{"component":1,"quantity":1,"amout":9}]}),
        json!({"kind":"note","name":"Note","status":"pending"}),
    ] {
        assert!(a.call("records create", &invalid).is_err(), "{invalid}");
    }
    a.add(json!({"kind":"category","name":"Changed"}))?;
    assert!(a.call(&cmd, &note).is_err());
    assert_eq!(a.read("records list note")?, json!([]));
    a.add(note)?;
    Ok(())
}

#[test]
fn new_status_list_must_not_repost_earlier_orders() -> Result<()> {
    let a = Agent::start()?;
    a.add(json!({"kind":"category","name":"Test"}))?;
    let id = a.call("create", &json!({"name":"Board","category":"Test"}))?["id"].clone();
    a.add(json!({"kind":"purchase","name":"Pending","date":"2026-01-01","status":"ordered","expectReceipt":false,"lines":[{"component":id,"quantity":4,"currency":"UAH","amount":100,"rate":10000}]}))?;
    let changed =
        json!({"kind":"reference","name":"purchases","fields":["ordered"],"receipts":["ordered"]});
    assert!(
        a.call("records create", &changed)
            .unwrap_err()
            .to_string()
            .contains("Receipt mismatch")
    );
    assert_eq!(a.read("stock list")?[0]["stock"], 0);
    assert_eq!(a.read("records list reference")?, json!([]));
    Ok(())
}

// Run the executable twice so confirmation cannot depend on in-process state.
impl Agent {
    fn confirm(&self, cmd: &str, body: &Value, preview: &Value) -> Result<Value> {
        let token = preview["token"].as_str().unwrap();
        let saved = self.call(&format!("{cmd} --confirm {token}"), body)?;
        assert_eq!(saved["dryRun"], false);
        assert_eq!(preview["dryRun"], true);
        Ok(saved)
    }
    fn board(&self) -> Result<()> {
        self.add(json!({"kind":"category","name":"Lab"}))?;
        self.call("create", &json!({"category":"Lab","name":"Board"}))?;
        Ok(())
    }
}

#[test]
fn update_receipt_replaces_positions_and_rechecks_balances() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    a.call("create", &json!({"category":"Lab","name":"Probe"}))?;
    let item = |id: i64, n: i64| json!({"component":id,"quantity":n,"currency":"UAH","rate":10000,"amount":123,"delivery":"Post"});
    let order=a.add(json!({"kind":"purchase","name":"Order","date":"2026-02-01","number":"N-5","status":"ordered","expectReceipt":false,"lines":[item(1,2),item(1,3)]}))?;
    let cmd = format!("records update {}", order["id"]);
    let patch = json!({"kind":"purchase","revision":1,"status":"received","expectReceipt":true});
    let preview = a.call(&cmd, &patch)?;
    assert_eq!(preview["before"], order);
    assert_eq!(preview["after"]["lines"], order["lines"]);
    assert_eq!(
        preview["balances"],
        json!([{"component":1,"before":0,"after":5}])
    );
    assert_eq!(a.read("stock list --component 1")?[0]["stock"], 0);
    let mut different = patch.clone();
    different["notes"] = json!("not reviewed");
    assert!(
        a.call(
            &format!("{cmd} --confirm {}", preview["token"].as_str().unwrap()),
            &different
        )
        .is_err()
    );
    let saved = a.confirm(&cmd, &patch, &preview)?;
    assert_eq!(saved["after"]["id"], order["id"]);
    assert_eq!(saved["after"]["revision"], 2);
    assert!(a.call(&cmd, &patch).is_err());
    assert_eq!(
        a.read("records list purchase")?.as_array().unwrap().len(),
        1
    );
    for invalid in [
        json!({"kind":"project","revision":2,"notes":"wrong type"}),
        json!({"kind":"purchase","revision":2,"expectReceipt":false,"notes":"wrong effect"}),
        json!({"kind":"purchase","revision":2,"status":"ordered"}),
        json!({"kind":"purchase","revision":2,"expectReceipt":true,"id":9}),
        json!({"kind":"purchase","revision":2,"expectReceipt":true,"status":"received"}),
    ] {
        assert!(a.call(&cmd, &invalid).is_err(), "{invalid}");
    }
    let change = json!({"kind":"purchase","revision":2,"expectReceipt":true,"lines":[item(2,4)]});
    let p = a.call(&cmd, &change)?;
    assert_eq!(
        p["balances"],
        json!([{"component":1,"before":5,"after":0},{"component":2,"before":0,"after":4}])
    );
    let project = a.add(json!({"kind":"project","name":"Kit"}))?;
    assert!(a.confirm(&cmd, &change, &p).is_err());
    let p = a.call(&cmd, &change)?;
    a.confirm(&cmd, &change, &p)?;
    a.add(json!({"kind":"expense","name":"Use","project":project["id"],"date":"2026-02-02","lines":[{"component":2,"quantity":1}]}))?;
    let undo = json!({"kind":"purchase","revision":3,"status":"ordered","expectReceipt":false});
    assert!(a.call(&cmd, &undo).is_err());
    assert_eq!(a.read("stock list --component 2")?[0]["stock"], 3);
    assert_eq!(
        a.read(&format!("records get {}", order["id"]))?["revision"],
        3
    );
    Ok(())
}

#[test]
fn project_patch_preserves_files_and_stock() -> Result<()> {
    let a = Agent::start()?;
    a.board()?;
    let mut lib = Library::open(&a.0.path().join("Library"))?;
    let data = json!({"kind":"project","id":-1,"revision":0,"name":"Kit","group":"G",
        "photos":["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4HiEGAAMfATYRArJ4AAAAAElFTkSuQmCC"],
        "documents":[{"name":"a.txt","size":5,"key":"data:;base64,SGVsbG8="}]});
    let project = lib.save_entry(serde_json::from_value(data)?)?;
    let cmd = format!("records update {}", project.id);
    let patch = json!({"kind":"project","revision":1,"name":"Meter","lines":[{"component":1,"quantity":8}]});
    let preview = a.call(&cmd, &patch)?;
    assert_eq!(preview["before"], json!(project));
    assert_eq!(
        preview["balances"],
        json!([{"component":1,"before":0,"after":0}])
    );
    let saved = a.confirm(&cmd, &patch, &preview)?;
    let after = a.read(&format!("projects get {}", project.id))?;
    assert_eq!(saved["after"], after);
    assert_eq!(after["photos"], json!(project.photos));
    assert_eq!(after["documents"], json!(project.documents));
    assert_eq!(after["group"], "G");
    assert_eq!(
        a.read(&format!("projects components {}", project.id))?[0]["shortage"],
        8
    );
    assert!(
        a.call(&cmd, &json!({"kind":"project","revision":2,"photos":[]}))
            .is_err()
    );
    assert!(
        a.call(
            "records update 1",
            &json!({"kind":"category","revision":1,"name":"X"})
        )
        .is_err()
    );
    Ok(())
}

mod gallery;

#[test]
fn initialize_an_unconfigured_profile_only_once() -> Result<()> {
    let home = tempfile::tempdir()?;
    let invoke = |dir: &str| -> Result<_> {
        Ok(Command::new(env!("CARGO_BIN_EXE_diycat"))
            .env("HOME", home.path())
            .args(["init", "--directory"])
            .arg(home.path().join(dir))
            .args(["--profile"])
            .arg(home.path().join("profile.json"))
            .output()?)
    };
    let dir = home.path().join("Sample Library");
    std::fs::create_dir(&dir)?;
    std::fs::create_dir(home.path().join("Other"))?;
    std::fs::write(home.path().join("profile.json"), r#"{"lang":"xx"}"#)?;
    assert!(!invoke("Sample Library")?.status.success());
    assert_eq!(std::fs::read_dir(&dir)?.count(), 0);
    std::fs::write(
        home.path().join("profile.json"),
        r#"{"lang":"ru","dark":true}"#,
    )?;
    let out = invoke("Sample Library")?;
    assert!(out.status.success(), "{:?}", out.stderr);
    let response: Value = serde_json::from_slice(&out.stdout)?;
    assert_eq!(response["uuid"], Library::open(&dir)?.uuid()?);
    assert!(!invoke("Other")?.status.success());
    assert_eq!(std::fs::read_dir(home.path().join("Other"))?.count(), 0);
    let agent = Agent(home);
    let cat = json!({"kind":"category","name":"Part","slug":"parts","categoryOrder":2});
    let preview = agent.call("records create", &cat)?;
    assert_eq!(preview["after"]["categoryOrder"], 2);
    agent.call(
        &format!(
            "records create --confirm {}",
            preview["token"].as_str().unwrap()
        ),
        &cat,
    )?;
    let card = json!({"name":"LED","category":"Part","slug":"led-test"});
    agent.call("create", &card)?;
    assert_eq!(agent.call("get 1", &Value::Null)?["slug"], "led-test");
    assert!(
        agent
            .call(
                "create",
                &json!({"name":"Other","category":"Part","slug":"led-test"})
            )
            .is_err()
    );
    Ok(())
}

#[test]
fn create_with_a_gap_keeps_ids_unique_and_unused_units_intact() -> Result<()> {
    let agent = Agent::start()?;
    let cat = json!({"kind":"category","name":"Device","fields":["V"],"rules":{"V":{"kind":"number","units":["V","mV"]}}});
    let token = agent.call("records create", &cat)?;
    agent.call(
        &format!(
            "records create --confirm {}",
            token["token"].as_str().unwrap()
        ),
        &cat,
    )?;
    let card =
        json!({"newId":14,"name":"LED","category":"Device","values":{"V":""},"units":{"V":"mV"}});
    assert_eq!(agent.call("create --dry-run", &card)?["after"]["id"], 14);
    assert!(agent.call("get 14", &Value::Null).is_err());
    assert_eq!(agent.call("create", &card)?["id"], 14);
    assert_eq!(agent.call("get 14", &Value::Null)?["units"]["V"], "mV");
    for id in [0, 13, 14, i64::MAX] {
        let invalid = json!({"newId":id,"name":"Other","category":"Device"});
        assert!(agent.call("create --dry-run", &invalid).is_err());
        assert!(agent.call("create", &invalid).is_err());
    }
    assert_eq!(
        agent.call("create", &json!({"name":"Cap","category":"Device"}))?["id"],
        15
    );
    Ok(())
}

mod configure;

mod management;

#[test]
fn shared_article_requires_review_of_the_exact_card() -> Result<()> {
    let a = Agent::start()?;
    a.add(json!({"kind":"category","name":"Lab"}))?;
    a.call(
        "create",
        &json!({"name":"Board","category":"Lab","article":"A-7"}),
    )?;
    let draft = json!({"name":"Probe","category":"Lab","article":" a-7 "});
    assert!(a.call("create", &draft).is_err());
    let preview = a.call("create --dry-run", &draft)?;
    assert_eq!(preview["articleMatches"][0]["id"], 1);
    let cmd = format!(
        "create --confirm-article {}",
        preview["token"].as_str().unwrap()
    );
    assert!(
        a.call(
            &cmd,
            &json!({"name":"Other","category":"Lab","article":"a-7"})
        )
        .is_err()
    );
    assert_eq!(a.call(&cmd, &draft)?["id"], 2);
    assert!(a.call(&cmd, &draft).is_err());
    assert_eq!(a.read("get 1")?["name"], "Board");
    a.call("update 2", &json!({"revision":1,"maker":"Example"}))?;
    a.call("update 2", &json!({"revision":2,"article":"B"}))?;
    let restore = "restore 2 1 --revision 3";
    assert!(a.read(restore).is_err());
    let token = a.read(&format!("{restore} --dry-run"))?["token"]
        .as_str()
        .unwrap()
        .to_owned();
    a.call("update 1", &json!({"revision":1,"name":"Revised"}))?;
    assert!(
        a.read(&format!("{restore} --confirm-article {token}"))
            .is_err()
    );
    let preview = a.read(&format!("{restore} --dry-run"))?;
    assert_eq!(preview["articleMatches"][0]["name"], "Revised");
    a.read(&format!(
        "{restore} --confirm-article {}",
        preview["token"].as_str().unwrap()
    ))?;
    assert_eq!(a.read("get 2")?["revision"], 4);
    Ok(())
}
