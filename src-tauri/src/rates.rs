use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct Quote {
    cc: String,
    rate: f64,
    exchangedate: String,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Rates {
    date: String,
    #[serde(default)]
    cached: bool,
    #[serde(default)]
    fetched: u64,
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
            let rate = (row.rate * 10000.).round() as i64;
            if values.insert(row.cc, rate).is_some_and(|old| old != rate) {
                return None;
            }
        }
    }
    (values.len() == 3).then_some(Rates {
        date,
        values,
        cached: false,
        fetched: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .ok()?
            .as_secs(),
    })
}
async fn fetch() -> Result<Rates, String> {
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

#[tauri::command]
pub async fn rates(app: tauri::AppHandle) -> Result<Rates, String> {
    let file = super::config(&app).map_err(|e| e.to_string())?;
    let rates = match fetch().await {
        Ok(rates) => {
            super::Settings::update(&file, |s| s.rates = Some(rates.clone()))
                .map_err(|e| e.to_string())?;
            rates
        }
        Err(error) => {
            let mut saved = super::Settings::read(&file)
                .map_err(|e| e.to_string())?
                .rates
                .ok_or(error)?;
            saved.cached = true;
            saved
        }
    };
    Ok(rates)
}

fn parse_cash(html: &str) -> Option<i64> {
    let rest = html.split_once("Средний курс в обменниках</td><td")?.1;
    let value = rest
        .split_once('>')?
        .1
        .split('<')
        .next()?
        .trim()
        .replace(',', ".")
        .parse::<f64>()
        .ok()?;
    (0.0001..=100000.)
        .contains(&value)
        .then_some((value * 10000.).round() as i64)
}

pub fn cash_rate(currency: String) -> Result<i64, String> {
    let url = match currency.as_str() {
        "USD" => "https://minfin.com.ua/currency/converter/",
        "EUR" => "https://minfin.com.ua/currency/converter/eur-uah/",
        _ => return Err("Unsupported currency".into()),
    };
    let unavailable = |_: reqwest::Error| "Minfin unavailable".to_string();
    let response = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(unavailable)?
        .get(url)
        .send()
        .map_err(unavailable)?
        .error_for_status()
        .map_err(unavailable)?;
    let page = response.text().map_err(unavailable)?;
    parse_cash(&page).ok_or("Minfin rate unavailable".into())
}

#[test]
fn parses_cash_quote_only_from_average_row() {
    assert_eq!(
        parse_cash("Средний курс в обменниках</td><td class='test'> 42,1234</td>"),
        Some(421234)
    );
    assert_eq!(parse_cash("Other 42"), None);
}

#[test]
#[ignore = "Requires public exchange-rate providers"]
fn live_rate_providers() -> Result<(), String> {
    for currency in ["USD", "EUR"] {
        assert!(cash_rate(currency.into())? > 0);
    }
    tauri::async_runtime::block_on(async {
        let quote = fetch().await?;
        assert_eq!(quote.values.len(), 3);

        Ok(())
    })
}

#[test]
fn reject_inconsistent_daily_quotes() {
    let quotes = || {
        [("USD", 42.0), ("EUR", 47.0), ("CNY", 5.75)]
            .map(|(cc, rate)| Quote {
                cc: cc.into(),
                rate,
                exchangedate: "07.01.2027".into(),
            })
            .into_iter()
            .collect::<Vec<_>>()
    };
    let mut missing = quotes();
    missing.pop();
    assert!(parse(missing).is_none(), "incomplete day");
    let mut mixed = quotes();
    mixed[0].exchangedate = "06.01.2027".into();
    assert!(parse(mixed).is_none(), "mixed trading days");
    let mut repeated = quotes();
    repeated.push(Quote {
        cc: "USD".into(),
        rate: 42.0,
        exchangedate: "07.01.2027".into(),
    });
    assert_eq!(parse(repeated).unwrap().values["USD"], 420000);
    let mut conflicting = quotes();
    conflicting.push(Quote {
        cc: "USD".into(),
        rate: 40.0,
        exchangedate: "07.01.2027".into(),
    });
    assert!(
        parse(conflicting).is_none(),
        "conflicting USD quotes must not silently replace one another"
    );
}

#[test]
fn malformed_cash_quotes_never_fall_through_to_another_cell() {
    for invalid in ["", "NaN", "inf", "-42", "100001", "0.00001", "41,00 USD"] {
        let html = format!("Средний курс в обменниках</td><td>{invalid}</td><td>42.00</td>");
        assert_eq!(parse_cash(&html), None, "{invalid}");
    }
    assert_eq!(cash_rate("GBP".into()).unwrap_err(), "Unsupported currency");
}
