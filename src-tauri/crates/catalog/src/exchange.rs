//! Legacy CSV exchange. Preview and commit run the same transaction.
use super::{Entry, Library, Part, Result, ledger, photos, specs};
use rusqlite::TransactionBehavior;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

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
fn unprotect(s: &str) -> String {
    if let Some(rest) = s.strip_prefix('\'')
        && protect(rest) == s
    {
        return rest.to_owned();
    }
    s.to_owned()
}
fn read(text: &str) -> Result<Vec<(usize, Row)>> {
    if text.len() > LIMIT {
        return Err("CSV exceeds 8 MiB".into());
    }
    // The csv reader accepts an unterminated quote at EOF. Reject truncated files first.
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut quoted = false;
    let mut start = true;
    let mut closed = false;
    let mut bytes = text.bytes().peekable();
    while let Some(b) = bytes.next() {
        if quoted {
            if b == b'"' && bytes.next_if_eq(&b'"').is_none() {
                quoted = false;
                closed = true;
            }
        } else if matches!(b, b',' | b'\r' | b'\n') {
            start = true;
            closed = false;
        } else if start && b == b'"' {
            quoted = true;
            start = false;
        } else if closed || b == b'"' || b == 0 {
            return Err("Invalid CSV quoting or character".into());
        } else {
            start = false;
        }
    }
    if quoted {
        return Err("Unclosed quoted CSV field".into());
    }
    let mut reader = csv::Reader::from_reader(text.as_bytes());
    let header: Vec<_> = reader
        .headers()?
        .iter()
        .map(|s| s.trim().to_owned())
        .collect();
    if header.iter().any(String::is_empty)
        || header.iter().collect::<BTreeSet<_>>().len() != header.len()
    {
        return Err("Empty or duplicate header".into());
    }
    let mut rows = Vec::new();
    for record in reader.records() {
        let record = record?;
        if rows.len() >= 5002 {
            return Err("Maximum 5000 records".into());
        }
        if (rows.len() + 1).saturating_mul(header.len()) > 500_000 {
            return Err("Too many CSV cells".into());
        }
        let line = record.position().unwrap().line() as usize;
        if header
            .iter()
            .map(String::len)
            .sum::<usize>()
            .saturating_mul(rows.len() + 1)
            > LIMIT * 2
        {
            return Err("CSV header too large".into());
        }
        let row: Row = header
            .iter()
            .cloned()
            .zip(record.iter().map(unprotect))
            .collect();
        rows.push((line, row));
    }
    if rows.len() >= 2
        && rows[0].1.get("name").is_some_and(|v| v == "Название")
        && rows[1].1.get("name").is_some_and(String::is_empty)
    {
        rows.drain(..2);
    }
    if rows.is_empty() || rows.len() > 5000 {
        return Err("Expected 1 to 5000 records".into());
    }
    Ok(rows)
}
fn active(s: &str) -> Result<bool> {
    match s.trim().to_lowercase().as_str() {
        "true" | "1" | "yes" | "y" | "да" | "так" => Ok(true),
        "false" | "0" | "no" | "n" | "нет" | "ні" | "" => Ok(false),
        _ => Err("Invalid is_active".into()),
    }
}
fn get<'a>(r: &'a Row, k: &str) -> &'a str {
    r.get(k).map_or("", |s| s.trim())
}

impl Library {
    pub fn export_csv(&self, scope: Scope) -> Result<Preview> {
        let tx = self.db.unchecked_transaction()?;
        let uuid = self.uuid()?;
        let categories = ledger::categories(&tx)?;
        let slug = |e: &Entry| key(&e.slug, &uuid, e.id);
        let mut output = csv::WriterBuilder::new()
            .terminator(csv::Terminator::CRLF)
            .from_writer(Vec::new());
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
                ordered.push((ledger::lineage(&categories, cat)?.len(), cat))
            }
            ordered.sort_by_key(|(depth, _)| *depth);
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
                for map in [&p.values, &p.units, &p.sign_before, &p.sign_after] {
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
        let text = format!("\u{feff}{}", String::from_utf8(output.into_inner()?)?);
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

fn part_from_row(
    row: &Row,
    old: Option<&Part>,
    category: &str,
    rules: &specs::Rules,
    single: bool,
    default_status: &str,
) -> Result<Part> {
    let mut p = old.cloned().unwrap_or_else(|| Part {
        id: -1,
        active: true,
        status: default_status.into(),
        ..Default::default()
    });
    if p.category != category {
        if old.is_some() {
            return Err("Change the category in the editor first".into());
        }
        p.category = category.to_owned();
    }
    let mut doc = serde_json::to_value(&p)?;
    for &(column, field) in BASE {
        let Some(value) = row.get(column) else {
            continue;
        };
        if (column == "slug" && old.is_some())
            || column == "category_slug"
            || (single
                && matches!(
                    column,
                    "status"
                        | "storage_location"
                        | "is_active"
                        | "interfaces"
                        | "power"
                        | "compatibility_notes"
                        | "store_url"
                ))
        {
            continue;
        }
        doc[field] = match column {
            "is_active" => json!(active(value)?),
            "interfaces" if value.trim().is_empty() => json!([]),
            "interfaces" => serde_json::from_str(value)?,
            "slug" => json!(value.trim()),
            _ => json!(value),
        };
    }
    p = serde_json::from_value(doc)?;
    for (k, value) in row {
        let Some(name) = k.strip_prefix("spec:") else {
            continue;
        };
        let unit = get(row, &format!("spec_unit:{name}"));
        for (prefix, signs) in [
            ("sign_before:", &mut p.sign_before),
            ("sign_after:", &mut p.sign_after),
        ] {
            if let Some(sign) = row.get(&format!("{prefix}{name}")) {
                if !sign.is_empty() && value.trim().is_empty() {
                    return Err(format!("Missing value: {name}").into());
                }
                if !sign.is_empty() {
                    signs.insert(name.into(), sign.clone());
                } else if single || !value.is_empty() {
                    signs.remove(name);
                }
            }
        }
        if value.is_empty() && unit.is_empty() && (!single || !p.values.contains_key(name)) {
            continue;
        }
        let Some(rule) = rules.get(name) else {
            if value.is_empty() && unit.is_empty() {
                continue;
            }
            return Err(format!("Unknown specification: {name}").into());
        };
        if !unit.is_empty() && value.trim().is_empty() {
            return Err(format!("Missing value: {name}").into());
        }
        let v = match rule.kind {
            specs::FieldKind::Checkbox
                if !value.is_empty() && !value.trim_start().starts_with('[') =>
            {
                serde_json::to_string(
                    &value
                        .split(';')
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>(),
                )?
            }
            specs::FieldKind::Range if value.contains("...") => value
                .split("...")
                .map(str::trim)
                .collect::<Vec<_>>()
                .join(" ... "),
            _ => value.clone(),
        };
        p.values.insert(name.into(), v);
        if !unit.is_empty() {
            p.units.insert(name.into(), unit.into());
        } else if single {
            p.units.remove(name);
        }
    }
    Ok(p)
}

fn change<T: Serialize>(line: usize, name: &str, before: Option<&T>, after: &T) -> Result<Value> {
    let old = serde_json::to_value(before)?;
    let new = serde_json::to_value(after)?;
    let mut values = Row::new();
    for (k, v) in new.as_object().unwrap() {
        if matches!(
            k.as_str(),
            "id" | "revision" | "createdAt" | "updatedAt" | "photos" | "stock"
        ) || old.get(k) == Some(v)
        {
            continue;
        }
        let from = cell(&old[k]);
        let to = cell(v);
        if old.is_null() && matches!(to.as_str(), "" | "[]" | "{}") {
            continue;
        }
        values.insert(
            k.clone(),
            if from.is_empty() {
                to
            } else {
                format!("{from} → {to}")
            },
        );
    }
    Ok(json!({"line":line,"name":name,"create":before.is_none(),"values":values}))
}

impl Library {
    pub fn import_csv(
        &mut self,
        scope: Scope,
        text: &str,
        confirm: Option<&str>,
    ) -> Result<Preview> {
        let records = read(text)?;
        let single = matches!(scope, Scope::Card(_));
        let category_mode = matches!(scope, Scope::Categories);
        let first = &records[0].1;
        if single && records.len() != 1 {
            return Err("Select a CSV with one component".into());
        }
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
        let token = preview_token(&tx, &serde_json::to_vec(&(&uuid, scope, text))?)?;
        if confirm.is_some_and(|v| v != token) {
            return Err("Preview expired. Review again.".into());
        }
        let mut cats: BTreeMap<_, _> = ledger::categories(&tx)?
            .into_values()
            .map(|c| (key(&c.slug, &uuid, c.id), c))
            .collect();
        let schema = specs::schema(&tx)?;
        let default_status = ledger::component_default(&tx)?;
        let mut parts = BTreeMap::new();
        if !category_mode {
            let balances = ledger::balances(&tx)?;
            let mut q = tx.prepare("SELECT document FROM components")?;
            for doc in q.query_map([], |r| r.get::<_, String>(0))? {
                let mut p: Part = serde_json::from_str(&doc?)?;
                p.stock = balances.get(&p.id).copied().unwrap_or_default();
                parts.insert(key(&p.slug, &uuid, p.id), p);
            }
        }
        let mut rows = Vec::new();
        let mut seen = BTreeSet::new();
        let mut imports = photos::Imports::default();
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
                    if old.is_some() && c.name != name {
                        return Err("Rename categories in the editor first".into());
                    }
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
                    if let Scope::Card(id) = scope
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
                    let mut p = part_from_row(
                        &r,
                        old,
                        category,
                        &schema[category],
                        single,
                        &default_status,
                    )?;
                    if parts.values().any(|other| {
                        other.id != p.id
                            && (other.name.to_lowercase() == name.to_lowercase()
                                || (!p.article.is_empty()
                                    && p.article.eq_ignore_ascii_case(&other.article)))
                    }) {
                        return Err("Duplicate name or article. Check slug.".into());
                    }
                    p = Self::validate(p)?;
                    specs::apply(&tx, &mut p)?;
                    if let Some(prev) = old
                        && serde_json::to_value(prev)? == serde_json::to_value(&p)?
                    {
                        return change(line, name, old, &p);
                    }
                    let saved = Self::write_part(&tx, &self.root, p, &mut imports, false)?;
                    let result = change(line, name, old, &saved)?;
                    parts.insert(key(&saved.slug, &uuid, saved.id), saved);
                    Ok(result)
                }
            };
            rows.push(process().map_err(|e| format!("CSV {line}: {e}"))?);
        }
        if confirm.is_some() {
            tx.commit()?;
            imports.commit();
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
mod tests {
    use super::*;
    const CATS: &str = "name,slug,parent_slug,is_active\nLab,lab,,true\nBoards,boards,lab,так\n";
    fn apply(lib: &mut Library, scope: Scope, text: &str) -> Result<()> {
        let preview = lib.import_csv(scope, text, None)?;
        lib.import_csv(scope, text, Some(&preview.token))?;
        Ok(())
    }
    #[test]
    fn legacy_categories_preview_rollback_and_conflict() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let draft = lib.import_csv(Scope::Categories, CATS, None)?;
        assert_eq!(draft.rows.len(), 2);
        assert!(lib.entries()?.is_empty());
        assert!(
            lib.import_csv(
                Scope::Categories,
                &CATS.replace("boards,lab", "boards,missing"),
                None
            )
            .is_err()
        );
        assert!(lib.entries()?.is_empty());
        apply(&mut lib, Scope::Categories, CATS)?;
        let entries = lib.entries()?;
        assert_eq!(entries[0].parent, Some(entries[1].id));
        assert!(
            lib.import_csv(Scope::Categories, CATS, Some(&draft.token))
                .is_err()
        );
        assert!(
            lib.import_csv(
                Scope::Categories,
                "name,slug,parent_slug\nLab,lab,boards",
                None
            )
            .is_err()
        );
        Ok(())
    }
    #[test]
    fn csv_keeps_identical_leaf_names_in_separate_branches() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        apply(
            &mut lib,
            Scope::Categories,
            "name,slug,parent_slug\nA,a,\nB,b,\nSame,left,a\nSame,right,b\n",
        )?;
        apply(
            &mut lib,
            Scope::Products,
            "name,slug,category_slug\nOne,one,left\nTwo,two,right\n",
        )?;
        let target = tempfile::tempdir()?;
        let mut other = Library::create(target.path())?;
        for scope in [Scope::Categories, Scope::Products] {
            apply(&mut other, scope, &lib.export_csv(scope)?.csv.unwrap())?;
        }
        let rows = other.entries()?;
        let cards = other.cards()?;
        assert_eq!(cards.len(), 2);
        for card in cards {
            let row = rows
                .iter()
                .find(|e| e.category_key() == &card.category)
                .unwrap();
            assert_eq!(row.slug, if card.name == "One" { "left" } else { "right" });
        }
        Ok(())
    }
    #[test]
    fn csv_roundtrip_preserves_individual_signs_and_display_rules() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        lib.save_entry(serde_json::from_value(json!({
          "kind":"category","name":"C","id":-1,"revision":0,"fields":["N"],
          "rules":{"N":{"kind":"number","allowSignBefore":true,"allowSignAfter":true,"showNoWhenEmpty":true}}
        }))?)?;
        lib.save(Part {
            id: -1,
            name: "Example".into(),
            category: "C".into(),
            values: BTreeMap::from([("N".into(), "12".into())]),
            sign_before: BTreeMap::from([("N".into(), "+".into())]),
            sign_after: BTreeMap::from([("N".into(), "%".into())]),
            ..Default::default()
        })?;
        let target = tempfile::tempdir()?;
        let mut other = Library::create(target.path())?;
        for scope in [Scope::Categories, Scope::Products] {
            apply(&mut other, scope, &lib.export_csv(scope)?.csv.unwrap())?;
        }
        let row = other.cards()?.pop().unwrap();
        assert_eq!(row.sign_before["N"], "+");
        assert_eq!(row.sign_after["N"], "%");
        assert_eq!(row.values["N"], "12");
        assert_eq!(other.category_rules()?, lib.category_rules()?);
        Ok(())
    }
    #[test]
    fn legacy_product_and_card_preserve_local_fields() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        apply(&mut lib, Scope::Categories, CATS)?;
        let mut e = lib.entries()?.pop().unwrap();
        e.fields = vec!["Modes".into(), "Voltage".into()];
        e.rules = serde_json::from_value(
            json!({"Modes":{"kind":"checkbox","options":["A","B"]},"Voltage":{"kind":"number","units":["V","mV"]}}),
        )?;
        lib.save_entry(e)?;
        let csv = "\u{feff}name,slug,category_slug,spec:Modes,spec:Voltage,spec_unit:Voltage,notes,is_active\r\nНазвание,Слаг,,,,,,\r\n,,,A; B,,V,,\r\n\"Board, A\",a,boards,A; B,3,mV,\"first\nsecond\",да\r\n";
        apply(&mut lib, Scope::Products, csv)?;
        let p = lib.cards()?.pop().unwrap();
        assert_eq!(p.values["Modes"], r#"["A","B"]"#);
        assert_eq!(p.units["Voltage"], "mV");
        assert_eq!(p.notes, "first\nsecond");
        let card = lib.export_csv(Scope::Card(p.id))?.csv.unwrap();
        assert!(card.contains("Название,Слаг"));
        assert!(card.contains("A; B"));
        assert!(card.contains("V; mV"));
        assert_eq!(read(&card)?.len(), 1);
        assert!(lib.import_csv(Scope::Card(p.id + 1), &card, None).is_err());
        apply(&mut lib, Scope::Card(p.id), &card)?;
        assert_eq!(lib.history(p.id)?.len(), 1);
        let edit = "name,slug,is_active,spec:Voltage,spec_unit:Voltage\nUpdated,a,false,4,V";
        let preview = lib.import_csv(Scope::Card(p.id), edit, None)?;
        assert_eq!(lib.cards()?[0].name, "Board, A");
        let saved = lib.save(Part {
            favorite: true,
            ..p
        })?;
        assert!(
            lib.import_csv(Scope::Card(saved.id), edit, Some(&preview.token))
                .is_err()
        );
        apply(&mut lib, Scope::Card(saved.id), edit)?;
        let edited = &lib.cards()?[0];
        assert!(edited.favorite && edited.active);
        assert_eq!(edited.name, "Updated");
        assert_eq!(edited.values["Voltage"], "4");
        assert_eq!(edited.units["Voltage"], "V");
        assert_eq!(edited.values["Modes"], r#"["A","B"]"#);
        Ok(())
    }
    #[test]
    fn reject_bad_batches_without_partial_changes() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        apply(&mut lib, Scope::Categories, CATS)?;
        for csv in [
            "name,name,category_slug\nA,A,boards",
            "name,category_slug\nA,lab\nA,boards",
            "name,category_slug,width_mm\nA,boards,2\nB,lab,-5",
            "name,category_slug,slug\nA,boards,a\nB,lab,a",
            "name,category_slug,spec:X\nA,boards,5",
            "name,category_slug\nA,missing",
            "name,category_slug\nA,boards,other",
        ] {
            assert!(lib.import_csv(Scope::Products, csv, None).is_err(), "{csv}");
            assert!(lib.cards()?.is_empty());
        }
        Ok(())
    }
    #[test]
    fn export_and_import_into_clean_library() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"kind":"category","name":"Деталі","fields":["Test"],"rules":{"Test":{"kind":"number"}}}))?)?;
        lib.save(Part {
            id: -1,
            name: "=1+1".into(),
            category: "Деталі".into(),
            interfaces: vec!["I2C".into()],
            values: BTreeMap::from([("Test".into(), "42".into())]),
            ..Default::default()
        })?;
        let categories = lib.export_csv(Scope::Categories)?.csv.unwrap();
        let products = lib.export_csv(Scope::Products)?.csv.unwrap();
        assert!(products.starts_with('\u{feff}'));
        assert!(products.contains("'=1+1"));
        apply(&mut lib, Scope::Products, &products)?;
        assert_eq!(lib.history(1)?.len(), 1);
        assert!(read("name,slug\nA,\"unfinished").is_err());
        let other = tempfile::tempdir()?;
        let mut dest = Library::create(other.path())?;
        apply(&mut dest, Scope::Categories, &categories)?;
        apply(&mut dest, Scope::Products, &products)?;
        let p = &dest.cards()?[0];
        assert_eq!(p.name, "=1+1");
        assert_eq!(p.interfaces, ["I2C"]);
        assert_eq!(p.values["Test"], "42");
        apply(&mut dest, Scope::Products, &products)?;
        assert_eq!(dest.history(p.id)?.len(), 1);
        Ok(())
    }
}
