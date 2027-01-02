use super::*;
pub(super) fn unprotect(s: &str) -> String {
    if let Some(rest) = s.strip_prefix('\'')
        && protect(rest) == s
    {
        return rest.to_owned();
    }
    s.to_owned()
}
pub(super) fn read(text: &str) -> Result<Vec<(usize, Row)>> {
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
pub(super) fn active(s: &str) -> Result<bool> {
    match s.trim().to_lowercase().as_str() {
        "true" | "1" | "yes" | "y" | "да" | "так" => Ok(true),
        "false" | "0" | "no" | "n" | "нет" | "ні" | "" => Ok(false),
        _ => Err("Invalid is_active".into()),
    }
}
pub(super) fn get<'a>(r: &'a Row, k: &str) -> &'a str {
    r.get(k).map_or("", |s| s.trim())
}

pub(super) fn part_from_row(
    row: &Row,
    old: Option<&Part>,
    category: &str,
    rules: &specs::Rules,
    scope: Scope,
    default_status: &str,
) -> Result<Part> {
    let single = matches!(scope, Scope::Card(_) | Scope::Replace(_));
    let mut p = old.cloned().unwrap_or_else(|| Part {
        id: -1,
        active: true,
        status: default_status.into(),
        ..Default::default()
    });
    // Explicit blanks prevent a category default from recreating a cleared value.
    // Leave fields outside the active schema alone.
    if matches!(scope, Scope::Replace(_)) {
        for name in rules.keys() {
            if let Some(value) = p.values.get_mut(name) {
                value.clear();
            }
            p.units.remove(name);
            p.sign_before.remove(name);
            p.sign_after.remove(name);
        }
    }
    p.category = category.to_owned();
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
        if !single && value.is_empty() && p.values.get(name).is_some_and(|v| !v.is_empty()) {
            if !unit.is_empty() && !p.units.get(name).is_some_and(|old| old == unit) {
                return Err(format!("Missing value for changed unit: {name}").into());
            }
            continue;
        }
        if value.is_empty()
            && unit.is_empty()
            && (!single || (!p.values.contains_key(name) && !p.units.contains_key(name)))
        {
            continue;
        }
        let Some(rule) = rules.get(name) else {
            // Retired fields still appear in exports. Never edit them through CSV.
            if (value.is_empty() && unit.is_empty())
                || (p.values.get(name) == Some(value)
                    && p.units.get(name).map_or("", String::as_str) == unit)
            {
                continue;
            }
            return Err(format!("Unknown specification: {name}").into());
        };
        if value.is_empty()
            && !unit.is_empty()
            && !p.values.contains_key(name)
            && rule.initial.is_empty()
        {
            p.units.insert(name.into(), unit.into());
            continue;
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
        } else if single && row.contains_key(&format!("spec_unit:{name}")) {
            p.units.remove(name);
        }
    }
    Ok(p)
}

pub(super) fn change<T: Serialize>(
    line: usize,
    name: &str,
    before: Option<&T>,
    after: &T,
) -> Result<Value> {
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
        if matches!(k.as_str(), "values" | "units" | "signBefore" | "signAfter")
            && let (Some(from), Some(to)) = (old[k].as_object(), v.as_object())
        {
            let fields: BTreeSet<_> = from.keys().chain(to.keys()).collect();
            let show = |value: Option<&Value>| {
                value
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("—")
                    .to_owned()
            };
            let changes = fields
                .into_iter()
                .filter(|name| from.get(*name) != to.get(*name))
                .map(|name| format!("{name} · {} → {}", show(from.get(name)), show(to.get(name))))
                .collect::<Vec<_>>();
            values.insert(k.clone(), changes.join("\n"));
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
