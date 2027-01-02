//! Legacy CSV exchange. Preview and commit run the same transaction.
use super::{Entry, Library, Part, Result, ledger, photos, specs};
use rusqlite::TransactionBehavior;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

// A matching label in an unrelated branch does not identify the same field.
fn check_move(
    part: &Part,
    category: &str,
    categories: &BTreeMap<i64, Entry>,
    by_key: &BTreeMap<&str, &Entry>,
) -> Result<()> {
    let source = by_key
        .get(part.category.as_str())
        .map(|row| ledger::lineage(categories, row))
        .transpose()?
        .unwrap_or_default();
    let target = ledger::lineage(
        categories,
        by_key.get(category).ok_or("Unknown category slug")?,
    )?;
    let common: BTreeSet<_> = source
        .iter()
        .zip(target)
        .take_while(|(a, b)| a.id == b.id)
        .flat_map(|(row, _)| &row.fields)
        .collect();
    if part
        .values
        .keys()
        .chain(part.units.keys())
        .chain(part.sign_before.keys())
        .chain(part.sign_after.keys())
        .any(|key| !common.contains(key))
    {
        return Err("Change the category in the editor first".into());
    }
    Ok(())
}

#[derive(Debug)]
struct BoundedCsv(Vec<u8>);
impl std::io::Write for BoundedCsv {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        if self.0.len() + bytes.len() + 3 > LIMIT {
            return Err(std::io::Error::other(
                "Export exceeds 8 MiB or 5000 records",
            ));
        }
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}
#[derive(Default)]
struct Duplicates {
    counts: BTreeMap<(bool, String), usize>,
}
impl Duplicates {
    fn keys(part: &Part) -> [(bool, String); 2] {
        [
            (false, part.name.to_lowercase()),
            (true, part.article.trim().to_lowercase()),
        ]
    }
    fn add(&mut self, part: &Part) {
        for key in Self::keys(part) {
            *self.counts.entry(key).or_default() += 1;
        }
    }
    fn check(&self, old: Option<&Part>, part: &Part) -> Result<bool> {
        let previous = old.map(Self::keys);
        for key in Self::keys(part) {
            if !key.1.is_empty()
                && !previous.as_ref().is_some_and(|keys| keys.contains(&key))
                && self.counts.get(&key).is_some_and(|count| *count > 0)
            {
                if key.0 {
                    return Ok(true);
                }
                return Err("Duplicate name. Check slug.".into());
            }
        }
        Ok(false)
    }
    fn replace(&mut self, old: Option<&Part>, part: &Part) {
        if let Some(old) = old {
            for key in Self::keys(old) {
                if let Some(count) = self.counts.get_mut(&key) {
                    *count -= 1;
                }
            }
        }
        self.add(part);
    }
}

type Row = BTreeMap<String, String>;
const LIMIT: usize = 8 * 1024 * 1024;
const BASE: &[(&str, &str)] = &[
    ("name", "name"),
    ("slug", "slug"),
    ("full_name", "full"),
    ("model", "model"),
    ("article", "article"),
    ("category_slug", "category"),
    ("manufacturer", "maker"),
    ("width_mm", "width"),
    ("length_mm", "length"),
    ("height_mm", "height"),
    ("storage_location", "location"),
    ("description", "description"),
    ("technical_specifications", "specs"),
    ("notes", "notes"),
    ("status", "status"),
    ("is_active", "active"),
    ("power", "power"),
    ("compatibility_notes", "compatibilityNotes"),
    ("store_url", "storeUrl"),
    ("interfaces", "interfaces"),
];

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Categories,
    Products,
    Card(i64),
    Replace(i64),
}

#[derive(Serialize)]
pub struct Preview {
    pub token: String,
    pub rows: Vec<Value>,
    pub csv: Option<String>,
}
fn key(slug: &str, uuid: &str, id: i64) -> String {
    if slug.is_empty() {
        format!("diycat-{uuid}-{id}")
    } else {
        slug.to_owned()
    }
}
fn cell(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        _ => v.to_string(),
    }
}
fn protect(s: &str) -> String {
    if s.trim_start().starts_with(['=', '+', '-', '@', '\''])
        && !s.parse::<f64>().is_ok_and(f64::is_finite)
    {
        format!("'{s}")
    } else {
        s.to_owned()
    }
}
fn readable_choices(raw: String) -> String {
    if let Ok(values) = serde_json::from_str::<Vec<String>>(&raw)
        && !values.is_empty()
        && !values[0].starts_with('[')
        && values
            .iter()
            .all(|v| !v.contains(';') && !v.is_empty() && v.trim() == v)
    {
        return values.join("; ");
    }
    raw
}

mod parse;
use parse::*;
impl Library {
    pub fn export_csv(&self, scope: Scope) -> Result<Preview> {
        let tx = self.db.unchecked_transaction()?;
        let uuid = self.uuid()?;
        let categories = ledger::categories(&tx)?;
        let slug = |e: &Entry| key(&e.slug, &uuid, e.id);
        let count: i64 = match scope {
            Scope::Products => {
                tx.query_row("SELECT count(*) FROM components", [], |row| row.get(0))?
            }
            Scope::Categories => categories.len() as i64,
            Scope::Card(_) => 1,
            Scope::Replace(_) => return Err("Replacement applies only to imports".into()),
        };
        if count > 5000 {
            return Err("Export exceeds 8 MiB or 5000 records".into());
        }
        let mut output = csv::WriterBuilder::new()
            .terminator(csv::Terminator::CRLF)
            .from_writer(BoundedCsv(Vec::new()));
        let mut rows = Vec::new();
        if matches!(scope, Scope::Categories) {
            let heads = [
                "name",
                "slug",
                "parent_slug",
                "is_active",
                "fields",
                "rules",
            ];
            output.write_record(heads)?;
            let mut ordered = Vec::new();
            for cat in categories.values() {
                let path = ledger::lineage(&categories, cat)?
                    .into_iter()
                    .map(|node| {
                        (
                            if node.category_order > 0 {
                                node.category_order
                            } else {
                                i64::MAX
                            },
                            node.name.to_lowercase(),
                            node.id,
                        )
                    })
                    .collect::<Vec<_>>();
                ordered.push((path, cat))
            }
            ordered.sort_by(|a, b| a.0.cmp(&b.0));
            for (_, e) in ordered {
                let values = [
                    e.name.clone(),
                    slug(e),
                    e.parent
                        .map(|id| slug(&categories[&id]))
                        .unwrap_or_default(),
                    (!e.inactive).to_string(),
                    serde_json::to_string(&e.fields)?,
                    serde_json::to_string(&e.rules)?,
                ];
                output.write_record(values.iter().map(|s| protect(s)))?;
                rows.push(json!({"name":e.name,"values":heads.into_iter().zip(values).map(|(k,v)|(k.to_owned(),v)).collect::<Row>()}));
            }
        } else {
            let mut parts = self.cards()?;
            parts.sort_by_cached_key(|p| (p.name.to_lowercase(), p.id));
            if let Scope::Card(id) = scope {
                parts.retain(|p| p.id == id)
            }
            let cats: BTreeMap<_, _> = categories
                .values()
                .map(|e| (e.category_key(), slug(e)))
                .collect();
            let schema = specs::schema(&tx)?;
            let mut names = BTreeSet::new();
            for p in &parts {
                names.extend(p.values.keys());
                if let Some(fields) = schema.get(&p.category) {
                    names.extend(fields.keys())
                }
            }
            let mut heads: Vec<_> = BASE.iter().map(|(k, _)| k.to_string()).collect();
            for prefix in ["spec:", "spec_unit:", "sign_before:", "sign_after:"] {
                heads.extend(names.iter().map(|k| format!("{prefix}{k}")))
            }
            if heads.len().saturating_mul(parts.len() + 2) > 500_000 {
                return Err("Too many CSV cells".into());
            }
            output.write_record(&heads)?;
            // The first label and the blank cell below it identify both helper rows in Django.
            let mut labels = vec![
                "Название",
                "Слаг",
                "Полное название",
                "Модель",
                "Артикул",
                "Категория (слаг)",
                "Производитель",
                "Ширина, мм",
                "Длина, мм",
                "Высота, мм",
                "Место хранения",
                "Описание",
                "Дополнительные характеристики",
                "Примечание",
                "Статус",
                "Активный",
                "Питание",
                "Совместимость",
                "Ссылка",
                "Интерфейсы",
            ]
            .into_iter()
            .map(String::from)
            .collect::<Vec<_>>();
            let mut hints = vec![String::new(); BASE.len()];
            hints[5] = cats.values().cloned().collect::<Vec<_>>().join("; ");
            hints[7..10].fill("число".into());
            hints[14] = self
                .entries()?
                .into_iter()
                .find(|e| e.kind == super::Kind::Reference && e.name == "components")
                .map_or_else(|| "Standard; Archived".into(), |e| e.fields.join("; "));
            hints[15] = "true; false".into();
            let used: BTreeSet<_> = parts.iter().map(|p| &p.category).collect();
            for prefix in ["", "Единица: ", "Знак до: ", "Знак после: "] {
                for name in &names {
                    labels.push(format!("{prefix}{name}"));
                    let mut options = Vec::new();
                    if matches!(prefix, "" | "Единица: ") {
                        for rule in used.iter().filter_map(|cat| schema.get(*cat)?.get(*name)) {
                            for v in rule.csv_hints(!prefix.is_empty()) {
                                if !options.contains(&v) {
                                    options.push(v)
                                }
                            }
                        }
                    }
                    hints.push(options.join("; "));
                }
            }
            output.write_record(labels.iter().map(|s| protect(s)))?;
            output.write_record(hints.iter().map(|s| protect(s)))?;
            for p in &parts {
                let mut data = serde_json::to_value(p)?;
                data["slug"] = json!(key(&p.slug, &uuid, p.id));
                data["category"] = json!(cats.get(&p.category).ok_or("Missing category")?);
                let mut values: Vec<_> = BASE.iter().map(|(_, k)| cell(&data[*k])).collect();
                for name in &names {
                    let raw = p.values.get(*name).cloned().unwrap_or_default();
                    let checkbox = schema
                        .get(&p.category)
                        .and_then(|s| s.get(*name))
                        .is_some_and(|r| r.kind == specs::FieldKind::Checkbox);
                    values.push(if checkbox { readable_choices(raw) } else { raw });
                }
                for map in [&p.units, &p.sign_before, &p.sign_after] {
                    values.extend(
                        names
                            .iter()
                            .map(|k| map.get(*k).cloned().unwrap_or_default()),
                    )
                }
                output.write_record(values.iter().map(|s| protect(s)))?;
                rows.push(json!({"name":p.name,"values":heads.iter().cloned().zip(values).collect::<Row>()}));
            }
        }
        if rows.is_empty() {
            return Err("Nothing to export".into());
        }
        let text = format!("\u{feff}{}", String::from_utf8(output.into_inner()?.0)?);
        if text.len() > LIMIT || rows.len() > 5000 {
            return Err("Export exceeds 8 MiB or 5000 records".into());
        }
        Ok(Preview {
            token: String::new(),
            rows,
            csv: Some(text),
        })
    }
}

impl Library {
    pub fn import_csv(
        &mut self,
        scope: Scope,
        text: &str,
        confirm: Option<&str>,
    ) -> Result<Preview> {
        let mut records = read(text)?;
        let single = matches!(scope, Scope::Card(_) | Scope::Replace(_));
        let category_mode = matches!(scope, Scope::Categories);
        let first = &records[0].1;
        if !first.contains_key("name")
            || (!category_mode && !single && !first.contains_key("category_slug"))
        {
            return Err("Missing name or category_slug header".into());
        }
        for k in first.keys() {
            if category_mode {
                if !matches!(
                    k.as_str(),
                    "name" | "slug" | "parent_slug" | "is_active" | "fields" | "rules"
                ) {
                    return Err(format!("Unknown category column: {k}").into());
                }
            } else if let Some(name) = k
                .strip_prefix("spec_unit:")
                .or_else(|| k.strip_prefix("sign_before:"))
                .or_else(|| k.strip_prefix("sign_after:"))
            {
                if !first.contains_key(&format!("spec:{name}")) {
                    return Err(format!("Missing spec:{name}").into());
                }
            } else if !k.starts_with("spec:") && !BASE.iter().any(|(key, _)| k == key) {
                return Err(format!("Unknown component column: {k}").into());
            }
        }
        let uuid = self.uuid()?;
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let token = preview_token(
            &tx,
            &serde_json::to_vec(&(self.root.canonicalize()?, &uuid, scope, text))?,
        )?;
        if confirm.is_some_and(|v| v != token) {
            return Err("Preview expired. Review again.".into());
        }
        let categories = ledger::categories(&tx)?;
        let by_key: BTreeMap<_, _> = categories
            .values()
            .map(|c| (c.category_key().as_str(), c))
            .collect();
        let mut cats: BTreeMap<_, _> = categories
            .values()
            .cloned()
            .map(|c| (key(&c.slug, &uuid, c.id), c))
            .collect();
        let schema = specs::schema(&tx)?;
        let default_status = ledger::component_default(&tx)?;
        let mut parts = BTreeMap::new();
        let mut duplicates = Duplicates::default();
        if !category_mode {
            let balances = ledger::balances(&tx)?;
            let mut q = tx.prepare("SELECT document FROM components")?;
            for doc in q.query_map([], |r| r.get::<_, String>(0))? {
                let mut p: Part = serde_json::from_str(&doc?)?;
                p.stock = balances.get(&p.id).copied().unwrap_or_default();
                duplicates.add(&p);
                parts.insert(key(&p.slug, &uuid, p.id), p);
            }
        }
        if let Scope::Card(id) | Scope::Replace(id) = scope {
            let target = parts
                .iter()
                .find(|(_, p)| p.id == id)
                .map(|(slug, _)| slug.as_str())
                .ok_or("Slug does not match selected component")?;
            records.retain(|(_, row)| get(row, "slug") == target);
            if records.len() != 1 {
                return Err("Select a CSV with one component".into());
            }
        }
        let mut rows = Vec::new();
        let mut seen = BTreeSet::new();
        let mut imports = photos::Imports::new(false, self.staged_files.is_some());
        for (line, r) in records {
            let mut process = || -> Result<Value> {
                let name = get(&r, "name");
                let slug = get(&r, "slug");
                if name.is_empty() {
                    return Err("Missing name".into());
                }
                if !slug.is_empty()
                    && (!seen.insert(slug.to_owned())
                        || slug.len() > 180
                        || !slug
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
                {
                    return Err("Duplicate or invalid slug".into());
                }
                if category_mode {
                    let old = cats.get(slug);
                    if old.is_none() && slug.starts_with(&format!("diycat-{uuid}-")) {
                        return Err("Unknown local category identifier".into());
                    }
                    let mut c = match old {
                        Some(c) => c.clone(),
                        None => serde_json::from_value(
                            json!({"kind":"category","name":name,"slug":slug,"id":-1,"revision":0}),
                        )?,
                    };
                    c.name = name.into();
                    if let Some(s) = r.get("is_active") {
                        c.inactive = !active(s)?;
                    }
                    if r.contains_key("parent_slug") {
                        c.parent = match get(&r, "parent_slug") {
                            "" => None,
                            s => Some(cats.get(s).ok_or("Unknown parent. Put parents first.")?.id),
                        };
                    }
                    if let Some(s) = r.get("fields").filter(|s| !s.is_empty()) {
                        let fields: Vec<String> = serde_json::from_str(s)?;
                        if old.is_some() && c.fields != fields {
                            return Err("Change category fields in the editor first".into());
                        }
                        c.fields = fields;
                    }
                    if let Some(s) = r.get("rules").filter(|s| !s.is_empty()) {
                        let rules = serde_json::from_str(s)?;
                        if old.is_some() && c.rules != rules {
                            return Err("Change field rules in the editor first".into());
                        }
                        c.rules = rules;
                    }
                    if let Some(prev) = old
                        && serde_json::to_value(prev)? == serde_json::to_value(&c)?
                    {
                        return change(line, name, old, &c);
                    }
                    let saved = Self::write_entry(&tx, &self.root, c, &mut imports)?;
                    let result = change(line, name, old, &saved)?;
                    cats.insert(key(&saved.slug, &uuid, saved.id), saved);
                    Ok(result)
                } else {
                    let old = parts.get(slug);
                    if old.is_none() && slug.starts_with(&format!("diycat-{uuid}-")) {
                        return Err("Unknown local component identifier".into());
                    }
                    if let Scope::Card(id) | Scope::Replace(id) = scope
                        && old.map(|p| p.id) != Some(id)
                    {
                        return Err("Slug does not match selected component".into());
                    }
                    let category = if single {
                        &old.unwrap().category
                    } else {
                        cats.get(get(&r, "category_slug"))
                            .ok_or("Unknown category slug")?
                            .category_key()
                    };
                    if let Some(part) = old
                        && &part.category != category
                    {
                        check_move(part, category, &categories, &by_key)?;
                    }
                    let rules = schema
                        .get(category)
                        .ok_or("Unknown category. Assign a category first.")?;
                    let mut p = part_from_row(&r, old, category, rules, scope, &default_status)?;
                    p = Self::validate(p)?;
                    let shared_article = duplicates.check(old, &p)?;
                    specs::apply_schema(&schema, &mut p)?;
                    if let Some(prev) = old
                        && serde_json::to_value(prev)? == serde_json::to_value(&p)?
                    {
                        return change(line, name, old, &p);
                    }
                    let saved = Self::write_part(&tx, &self.root, p, &mut imports)?;
                    let mut result = change(line, name, old, &saved)?;
                    if shared_article {
                        result["duplicateArticle"] = json!(saved.article);
                    }
                    duplicates.replace(old, &saved);
                    parts.insert(key(&saved.slug, &uuid, saved.id), saved);
                    Ok(result)
                }
            };
            rows.push(process().map_err(|e| format!("CSV {line}: {e}"))?);
        }
        if confirm.is_some() {
            tx.commit()?;
            self.finish_import(imports);
        } else {
            tx.rollback()?;
        }
        Ok(Preview {
            rows,
            token,
            csv: None,
        })
    }
}

pub(super) fn preview_token(tx: &rusqlite::Connection, input: &[u8]) -> Result<String> {
    let mut digest = Sha256::new();
    digest.update(input);
    digest.update(super::removal::generation(tx)?.to_le_bytes());
    for sql in [
        "SELECT id,revision FROM entries ORDER BY id",
        "SELECT id,revision FROM components ORDER BY id",
    ] {
        let mut q = tx.prepare(sql)?;
        digest.update(sql);
        for pair in q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (id, revision) = pair?;
            digest.update(id.to_le_bytes());
            digest.update(revision.to_le_bytes());
        }
    }
    let token: String = digest
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Ok(token)
}

#[cfg(test)]
mod tests;
