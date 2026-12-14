//! Import the pre-order Django Purchase model only. Never import stock totals as receipts.
use super::{Entry, Library, Result, exchange, ledger, photos};
use rusqlite::{TransactionBehavior, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeSet;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Receipt {
    source_id: i64,
    component: i64,
    purchased_at: String,
    quantity: i64,
    price_minor: i64,
    #[serde(default)]
    store_url: String,
}

impl Library {
    pub fn legacy_purchases(&mut self, input: Value, confirm: Option<&str>) -> Result<Value> {
        let bytes = serde_json::to_vec(&("legacy-purchases", self.uuid()?, &input))?;
        let rows: Vec<Receipt> = serde_json::from_value(input)?;
        if !(1..=5000).contains(&rows.len()) {
            return Err("Expected 1 to 5000 purchases".into());
        }
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let token = exchange::preview_token(&tx, &bytes)?;
        if confirm.is_some_and(|v| v != token) {
            return Err("Preview expired. Review again.".into());
        }
        tx.execute_batch("CREATE TABLE IF NOT EXISTS legacy_purchases(source INTEGER PRIMARY KEY,entry INTEGER NOT NULL UNIQUE) STRICT;")?;
        let mut imports = photos::Imports::default();
        let before = ledger::balances(&tx)?;
        let mut affected = BTreeSet::new();
        let mut receipts = Vec::new();
        for row in rows {
            let id = row.source_id;
            if id<=0 || !(0..=999_999_999_999).contains(&row.price_minor) || !tx.query_row(
                "SELECT date(?1,'+0 days') IS ?1 AND length(?1)=10 AND EXISTS(SELECT 1 FROM components WHERE id=?2)",
                params![row.purchased_at,row.component],|r|r.get::<_,bool>(0))?{
                return Err(format!("Invalid date, price or component in Purchase {id}").into())
            }
            if tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM legacy_purchases WHERE source=?)",
                [id],
                |r| r.get::<_, bool>(0),
            )? {
                return Err(format!("Purchase {id} was already included").into());
            }
            let entry: Entry = serde_json::from_value(json!({
                "kind":"purchase","id":-1,"revision":0,"name":format!("Purchase #{id}"),
                "date":row.purchased_at,"status":"received","number":format!("legacy-{id}"),
                "lines":[{"component":row.component,"quantity":row.quantity,"url":row.store_url,
                "amount":row.price_minor,"currency":"UAH","rate":10000}]
            }))?;
            let saved = Self::write_entry(&tx, &self.root, entry, &mut imports)?;
            tx.execute(
                "INSERT INTO legacy_purchases VALUES(?,?)",
                params![id, saved.id],
            )?;
            affected.insert(row.component);
            receipts.push(json!({"sourceId":id,"component":row.component,"quantity":row.quantity,"priceMinor":row.price_minor,"purchasedAt":row.purchased_at}));
        }
        let after = ledger::balances(&tx)?;
        let balances=affected.into_iter().map(|id|json!({"component":id,"before":before.get(&id).copied().unwrap_or_default(),"after":after[&id]})).collect::<Vec<_>>();
        if confirm.is_some() {
            tx.commit()?
        } else {
            tx.rollback()?
        }
        Ok(
            json!({"dryRun":confirm.is_none(),"token":token,"balances":balances,"receipts":receipts}),
        )
    }
}

#[test]
fn preview_is_atomic_and_legacy_receipts_are_counted_once() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut lib = Library::create(dir.path())?;
    let part = lib.save(super::Part {
        id: -1,
        name: "Part".into(),
        category: "Boards".into(),
        ..Default::default()
    })?;
    let row = json!({"sourceId":7,"component":part.id,"quantity":3,"priceMinor":125,"purchasedAt":"2024-02-29","storeUrl":"https://example.org"});
    assert!(lib.legacy_purchases(json!([row, row]), None).is_err());
    let mut bad = row.clone();
    bad["purchasedAt"] = json!("2025-02-29");
    assert!(lib.legacy_purchases(json!([bad]), None).is_err());
    let input = json!([row]);
    let preview = lib.legacy_purchases(input.clone(), None)?;
    assert_eq!(preview["balances"][0]["after"], 3);
    assert!(lib.entries()?.is_empty());
    assert_eq!(lib.cards()?[0].stock, 0);
    let token = preview["token"].as_str().unwrap();
    lib.save(super::Part {
        favorite: true,
        ..part
    })?;
    assert!(lib.legacy_purchases(input.clone(), Some(token)).is_err());
    let next = lib.legacy_purchases(input.clone(), None)?;
    lib.legacy_purchases(input.clone(), next["token"].as_str())?;
    let mut lib = Library::open(dir.path())?;
    assert!(lib.legacy_purchases(input, None).is_err());
    assert_eq!(lib.cards()?[0].stock, 3);
    let receipt = &lib.entries()?[0];
    assert_eq!(receipt.lines[0].amount, 125);
    assert_eq!(receipt.lines[0].url, "https://example.org");
    Ok(())
}
