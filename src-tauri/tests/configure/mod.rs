use super::{Agent, Result, json};

fn fresh() -> Result<Agent> {
    let a = Agent(tempfile::tempdir()?);
    std::fs::create_dir(a.0.path().join("catalog"))?;
    a.read(&format!(
        "init --directory {}",
        a.0.path().join("catalog").display()
    ))?;
    Ok(a)
}

#[test]
fn configure_category_preserves_inherited_values_and_edits_one_limit() -> Result<()> {
    let a = fresh()?;
    let parent=a.add(json!({"kind":"category","name":"Lab","fields":["V"],"rules":{"V":{"kind":"number","units":["V","mV"],"min":"0","max":"50"}}}))?;
    a.add(json!({"kind":"category","name":"Meter","parent":parent["id"]}))?;
    let part = json!({"name":"A","category":"Meter","values":{"V":"7"},"units":{"V":"mV"}});
    a.call("create --dry-run", &part)?;
    a.call("create", &part)?;
    let cmd = "records configure 1";
    let patch = json!({"kind":"category","revision":1,"fieldRenames":{"V":"Voltage"},"fields":["Voltage","Mode"],"rules":{"Voltage":{"max":"25"},"Mode":{"kind":"radio","options":["A","B"],"initial":"B"}}});
    let preview = a.call(cmd, &patch)?;
    assert_eq!(preview["impact"]["components"], json!([1]));
    assert_eq!(a.read("records get 1")?, parent);
    assert_eq!(a.read("get 1")?["values"], part["values"]);
    let saved = a.confirm(cmd, &patch, &preview)?;
    assert_eq!(saved["impact"], preview["impact"]);
    let schema = a.read("schema")?;
    assert_eq!(schema["Meter"]["Voltage"]["min"], "0");
    assert_eq!(schema["Meter"]["Voltage"]["max"], "25");
    let card = a.read("get 1")?;
    assert_eq!(card["values"], json!({"Voltage":"7","Mode":"B"}));
    assert_eq!(card["units"], json!({"Voltage":"mV"}));
    assert!(a.call(cmd, &patch).is_err());
    for bad in [
        json!({"rules":{"Voltage":{"max":"6"}}}),
        json!({"fields":["Mode"]}),
        json!({"categoryOrder":12}),
        json!({"name":"Lab"}),
    ] {
        let mut body = json!({"kind":"category","revision":2});
        body.as_object_mut()
            .unwrap()
            .extend(bad.as_object().unwrap().clone());
        assert!(a.call(cmd, &body).is_err());
    }
    let update = json!({"revision":card["revision"],"values":{"Voltage":"15","Mode":"A"}});
    assert_eq!(
        a.call("update 1 --dry-run", &update)?["after"]["units"],
        card["units"]
    );
    a.call("update 1", &update)?;
    assert_eq!(a.read("get 1")?["values"], update["values"]);
    Ok(())
}

#[test]
fn configure_lists_cannot_reclassify_stock_or_lose_linked_edits() -> Result<()> {
    let a = fresh()?;
    a.board()?;
    a.add(json!({"kind":"reference","name":"stores","fields":["Shop"]}))?;
    a.add(json!({"kind":"reference","name":"purchases","fields":["waiting","arrived"],"receipts":["arrived"]}))?;
    a.add(json!({"kind":"purchase","name":"O","group":"Shop","date":"2026-01-01","status":"arrived","expectReceipt":true,"lines":[{"component":1,"quantity":3,"amount":100,"rate":10000,"currency":"UAH"}]}))?;
    let cmd = "records configure 2";
    let change = json!({"kind":"reference","revision":1,"fieldRenames":{"Shop":"Lab"}});
    let p = a.call(cmd, &change)?;
    assert_eq!(p["impact"]["records"], json!([4]));
    assert_eq!(a.read("records get 4")?["group"], "Shop");
    a.add(json!({"kind":"note","name":"New"}))?;
    assert!(a.confirm(cmd, &change, &p).is_err());
    let p = a.call(cmd, &change)?;
    a.confirm(cmd, &change, &p)?;
    assert_eq!(a.read("records get 4")?["group"], "Lab");
    let bad =
        json!({"kind":"reference","revision":2,"fieldRenames":{"Lab":"Shop"},"fields":["New"]});
    assert!(a.call(cmd, &bad).is_err());
    let statuses = "records configure 3";
    assert!(
        a.call(
            statuses,
            &json!({"kind":"reference","revision":1,"receipts":[]})
        )
        .is_err()
    );
    let add = json!({"kind":"reference","revision":1,"fields":["waiting","arrived","lost"]});
    a.confirm(statuses, &add, &a.call(statuses, &add)?)?;
    assert_eq!(a.read("records get 3")?["receipts"], json!(["arrived"]));
    assert_eq!(a.read("stock list")?[0]["stock"], 3);
    Ok(())
}

#[test]
fn configure_tree_previews_siblings_and_blocks_cycles() -> Result<()> {
    let a = fresh()?;
    a.board()?;
    a.add(json!({"kind":"category","name":"Parts","fields":["Test"]}))?;
    a.add(json!({"kind":"category","name":"Tools","parent":2}))?;
    let cmd = "records configure 1";
    let move_to = json!({"kind":"category","revision":1,"parent":2,"siblings":[1,3]});
    let p = a.call(cmd, &move_to)?;
    assert_eq!(p["impact"]["records"], json!([3]));
    assert_eq!(p["after"]["categoryOrder"], 1);
    a.confirm(cmd, &move_to, &p)?;
    assert_eq!(a.read("categories")?["Lab"], json!(["Test"]));
    assert!(
        a.call(
            "records configure 2",
            &json!({"kind":"category","revision":1,"parent":1,"siblings":[2]})
        )
        .is_err()
    );
    let rename = json!({"kind":"category","revision":2,"name":"Bench","inactive":true});
    a.confirm(cmd, &rename, &a.call(cmd, &rename)?)?;
    assert_eq!(a.read("get 1")?["category"], "Bench");
    assert_eq!(a.read("records get 1")?["inactive"], true);
    Ok(())
}

#[test]
fn configure_retains_an_explicit_unit_even_without_a_value() -> Result<()> {
    let a = fresh()?;
    a.add(json!({"kind":"category","name":"Lab","fields":["V"],"rules":{"V":{"kind":"number","units":["V","mV"]}}}))?;
    a.call(
        "create",
        &json!({"name":"A","category":"Lab","values":{"V":""},"units":{"V":"mV"}}),
    )?;
    let invalid = json!({"kind":"category","revision":1,"rules":{"V":{"units":["V"]}}});
    assert!(
        a.call("records configure 1", &invalid)
            .unwrap_err()
            .to_string()
            .contains("incompatible")
    );
    Ok(())
}
