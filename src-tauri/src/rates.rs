use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Quote {
    cc: String,
    rate: f64,
    exchangedate: String,
}
#[derive(Serialize)]
pub struct Rates {
    date: String,
    values: BTreeMap<String, i64>,
}
fn parse(rows: Vec<Quote>) -> Option<Rates> {
    let mut values = BTreeMap::new();
    let mut date = String::new();
    for row in rows {
        if matches!(row.cc.as_str(), "USD" | "CNY" | "EUR") {
            if row.exchangedate.is_empty()
                || (!date.is_empty() && date != row.exchangedate)
                || !(0.0001..=100000.).contains(&row.rate)
            {
                return None;
            }
            date = row.exchangedate;
            values.insert(row.cc, (row.rate * 10000.).round() as i64);
        }
    }
    (values.len() == 3).then_some(Rates { date, values })
}
#[tauri::command]
pub async fn rates() -> Result<Rates, String> {
    let unavailable = |_: reqwest::Error| "NBU unavailable".to_string();
    let rows = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(unavailable)?
        .get("https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json")
        .send()
        .await
        .map_err(unavailable)?
        .error_for_status()
        .map_err(unavailable)?
        .json()
        .await
        .map_err(unavailable)?;
    parse(rows).ok_or("Incomplete rates".into())
}
#[test]
fn fixed_precision() {
    let rows = || {
        ["USD", "EUR", "CNY"].map(|cc| Quote {
            cc: cc.into(),
            rate: 42.1234,
            exchangedate: "14.12.2026".into(),
        })
    };
    assert_eq!(parse(rows().into()).unwrap().values["USD"], 421234);
    let mut bad = rows();
    bad[1].rate = 0.;
    assert!(parse(bad.into()).is_none());
}
