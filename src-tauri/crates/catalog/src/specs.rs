//! Local specification definitions. Old cards keep their string values and revisions.
use super::{Entry, Library, Part, Result, ledger};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default, Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum FieldKind {
    #[default]
    String,
    Text,
    Number,
    Range,
    Pair,
    Boolean,
    Radio,
    Checkbox,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct Rule {
    pub(crate) kind: FieldKind,
    options: Vec<String>,
    units: Vec<String>,
    pub(super) initial: String,
    prefix: String,
    suffix: String,
    separator: String,
    required: bool,
    show_no_when_empty: bool,
    allow_sign_before: bool,
    allow_sign_after: bool,
    show_signs: bool,
    allow_single_value: bool,
    ordered_range: bool,
    require_both_values: bool,
    restrict_choices: bool,
    min: String,
    max: String,
}
pub type Rules = BTreeMap<String, Rule>;

impl Default for Rule {
    fn default() -> Self {
        Self {
            kind: FieldKind::String,
            options: Vec::new(),
            units: Vec::new(),
            initial: String::new(),
            prefix: String::new(),
            suffix: String::new(),
            separator: String::new(),
            required: false,
            show_no_when_empty: false,
            allow_sign_before: false,
            allow_sign_after: false,
            show_signs: false,
            allow_single_value: true,
            ordered_range: true,
            require_both_values: true,
            restrict_choices: true,
            min: String::new(),
            max: String::new(),
        }
    }
}
fn number(value: &str) -> Result<f64> {
    let v = value.trim().parse::<f64>()?;
    if !v.is_finite() {
        return Err("Expected a finite number".into());
    }
    Ok(v)
}
fn distinct(items: &[String]) -> bool {
    let mut seen = BTreeSet::new();
    items
        .iter()
        .all(|s| !s.trim().is_empty() && s.trim() == s && seen.insert(s))
}
impl Rule {
    pub(crate) fn csv_hints(&self, units: bool) -> Vec<String> {
        use FieldKind::*;
        if units {
            return self.units.clone();
        }
        match self.kind {
            Radio | Checkbox => self.options.clone(),
            Boolean => vec!["true".into(), "false".into()],
            Range => vec!["число...число".into()],
            Pair => vec!["числоxчисло".into()],
            Number => vec!["число".into()],
            _ => vec![],
        }
    }
    fn check(&self) -> Result<()> {
        use FieldKind::*;
        if (self.kind != Number && (self.allow_sign_before || self.allow_sign_after))
            || [&self.prefix, &self.suffix, &self.separator]
                .iter()
                .any(|s| s.chars().count() > 120)
            || (self.kind != Number && (!self.prefix.is_empty() || !self.suffix.is_empty()))
            || (self.kind != Range && !self.separator.is_empty())
        {
            return Err("Invalid number format".into());
        }
        if !distinct(&self.options) || !distinct(&self.units) {
            return Err("Expected distinct, nonempty options and units".into());
        }
        if matches!(self.kind, Radio | Checkbox) && self.restrict_choices && self.options.is_empty()
            || !matches!(self.kind, Radio | Checkbox) && !self.options.is_empty()
        {
            return Err("Check the available choices".into());
        }
        if self.kind != Number && (!self.min.is_empty() || !self.max.is_empty()) {
            return Err("Only numbers accept limits".into());
        }
        let min = (!self.min.is_empty())
            .then(|| number(&self.min))
            .transpose()?;
        let max = (!self.max.is_empty())
            .then(|| number(&self.max))
            .transpose()?;
        if min.zip(max).is_some_and(|(a, b)| a > b) {
            return Err("Minimum exceeds maximum".into());
        }
        if !self.initial.is_empty() {
            self.validate(&self.initial)?;
        }
        Ok(())
    }
    fn validate(&self, value: &str) -> Result<()> {
        use FieldKind::*;
        if value.trim().is_empty() {
            return if self.required {
                Err("Value required".into())
            } else {
                Ok(())
            };
        }
        match self.kind {
            Number => {
                let n = number(value)?;
                if (!self.min.is_empty() && n < number(&self.min)?)
                    || (!self.max.is_empty() && n > number(&self.max)?)
                {
                    return Err("Number outside limits".into());
                }
            }
            Range => {
                if let Some((from, to)) = value.split_once(" ... ") {
                    if number(from)? > number(to)? && self.ordered_range {
                        return Err("Reversed range".into());
                    }
                } else if self.allow_single_value {
                    number(value)?;
                } else {
                    return Err("Both range limits are required".into());
                }
            }
            Pair => {
                if let Some((a, b)) = value.split_once('x') {
                    number(a)?;
                    number(b)?;
                } else if self.require_both_values {
                    return Err("Both dimensions are required".into());
                } else {
                    number(value)?;
                }
            }
            Boolean if !matches!(value, "true" | "false") => {
                return Err("Expected true or false".into());
            }
            Radio if self.restrict_choices && !self.options.iter().any(|item| item == value) => {
                return Err("Unknown option".into());
            }
            Checkbox => {
                let items: Vec<std::string::String> = serde_json::from_str(value)?;
                if (self.required && items.is_empty())
                    || !distinct(&items)
                    || (self.restrict_choices && items.iter().any(|v| !self.options.contains(v)))
                {
                    return Err("Check selected options".into());
                }
            }
            _ => (),
        }
        Ok(())
    }
}

pub fn validate_entry(entry: &Entry) -> Result<()> {
    let mut seen = BTreeSet::new();
    if entry
        .fields
        .iter()
        .any(|field| !seen.insert(field.to_lowercase()))
        || !distinct(&entry.fields)
        || entry.fields.iter().any(|name| name.chars().count() > 120)
    {
        return Err("Use unique field names up to 120 characters".into());
    }
    for (name, rule) in &entry.rules {
        if !entry.fields.contains(name) {
            return Err("Unknown field definition".into());
        }
        rule.check().map_err(|e| format!("{name}: {e}"))?;
    }
    Ok(())
}

pub fn schema(db: &Connection) -> Result<BTreeMap<String, Rules>> {
    let rows = ledger::categories(db)?;
    let mut schema = BTreeMap::new();
    for row in rows.values() {
        let mut rules = Rules::new();
        for ancestor in ledger::lineage(&rows, row)? {
            for name in &ancestor.fields {
                rules
                    .entry(name.clone())
                    .or_insert_with(|| ancestor.rules.get(name).cloned().unwrap_or_default());
            }
        }
        schema.insert(row.category_key().clone(), rules);
    }
    Ok(schema)
}

// Validate only affected categories. Missing required values can be filled on the next card edit.
pub(super) fn rename_fields(
    db: &Connection,
    rows: &BTreeMap<i64, Entry>,
    entry: &Entry,
) -> Result<()> {
    let original = rows
        .get(&entry.id)
        .ok_or("Save the category before renaming a field")?;
    let mut targets = BTreeSet::new();
    for (old, new) in &entry.field_renames {
        if !original.fields.contains(old)
            || !entry.fields.contains(new)
            || entry.fields.contains(old)
            || !targets.insert(new)
        {
            return Err("Invalid field rename".into());
        }
    }
    let mut updated = rows.clone();
    updated.insert(entry.id, entry.clone());
    for category in rows.values() {
        let path = ledger::lineage(rows, category)?;
        if !path.iter().any(|e| e.id == entry.id) {
            continue;
        }
        let next = ledger::lineage(&updated, &updated[&category.id])?;
        for (old, new) in &entry.field_renames {
            if path.iter().find(|e| e.fields.contains(old)).map(|e| e.id) != Some(entry.id)
                || path.iter().any(|e| e.fields.contains(new))
                || next.iter().find(|e| e.fields.contains(new)).map(|e| e.id) != Some(entry.id)
            {
                return Err(format!("Conflicting inherited field in {}", category.name).into());
            }
        }
        let mut query = db.prepare("SELECT document FROM components WHERE category=?")?;
        let documents = query
            .query_map([category.category_key()], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        for json in documents {
            let mut card: Part = serde_json::from_str(&json)?;
            let mut changed = false;
            for (old, new) in &entry.field_renames {
                for map in [
                    &mut card.values,
                    &mut card.units,
                    &mut card.sign_before,
                    &mut card.sign_after,
                ] {
                    if map.contains_key(new) {
                        return Err(format!("{} already contains {new}", card.name).into());
                    }
                    if let Some(value) = map.remove(old) {
                        map.insert(new.clone(), value);
                        changed = true;
                    }
                }
            }
            if changed {
                record_change(db, &mut card)?;
            }
        }
    }
    Ok(())
}

pub(super) fn record_change(db: &Connection, card: &mut Part) -> Result<()> {
    card.updated_at = Some(db.query_row("SELECT unixepoch()", [], |r| r.get(0))?);
    card.revision += 1;
    let document = serde_json::to_string(&card)?;
    db.execute(
        "UPDATE components SET document=?1,revision=?2 WHERE id=?3",
        rusqlite::params![document, card.revision, card.id],
    )?;
    db.execute(
        "INSERT INTO changes(component_id,revision,document) VALUES(?,?,?)",
        rusqlite::params![card.id, card.revision, document],
    )?;
    Ok(())
}

pub fn check_existing(db: &Connection, previous: &BTreeMap<String, Rules>) -> Result<()> {
    let mut statement = db.prepare("SELECT document FROM components WHERE category=?")?;
    for (category, rules) in schema(db)? {
        if previous.get(&category) == Some(&rules) {
            continue;
        }
        for row in statement.query_map([&category], |row| row.get::<_, String>(0))? {
            let mut card: Part = serde_json::from_str(&row?)?;
            let mut changed = false;
            if card
                .units
                .keys()
                .any(|k| !card.values.contains_key(k) && !rules.contains_key(k))
            {
                return Err("Unit without a field".into());
            }
            if card
                .sign_before
                .keys()
                .chain(card.sign_after.keys())
                .any(|k| !rules.contains_key(k))
            {
                return Err(format!(
                    "Clear saved number signs on {} before removing the field",
                    card.name
                )
                .into());
            }
            for (name, rule) in &rules {
                if !rule.initial.is_empty()
                    && !previous
                        .get(&category)
                        .is_some_and(|r| r.contains_key(name))
                    && !card.values.contains_key(name)
                {
                    card.values.insert(name.clone(), rule.initial.clone());
                    if let Some(first) = rule.units.first() {
                        card.units
                            .entry(name.clone())
                            .or_insert_with(|| first.clone());
                    }
                    changed = true;
                }
                // Empty measurements can still have an explicitly selected unit.
                if card
                    .values
                    .get(name)
                    .is_some_and(|value| !value.is_empty() && rule.validate(value).is_err())
                    || (card.sign_before.contains_key(name)
                        && (rule.kind != FieldKind::Number || !rule.allow_sign_before))
                    || (card.sign_after.contains_key(name)
                        && (rule.kind != FieldKind::Number || !rule.allow_sign_after))
                    || card
                        .units
                        .get(name)
                        .is_some_and(|unit| !rule.units.contains(unit))
                {
                    return Err(format!(
                        "{} · {name}: incompatible with existing component {}",
                        category, card.name
                    )
                    .into());
                }
            }
            if changed {
                record_change(db, &mut card)?;
            }
        }
    }
    Ok(())
}

pub fn apply(db: &Connection, part: &mut Part) -> Result<()> {
    let all = schema(db)?;
    if !all.is_empty()
        && !all.contains_key(&part.category)
        && !db.query_row(
            "SELECT EXISTS(SELECT 1 FROM components WHERE id=? AND category=?)",
            rusqlite::params![part.id, part.category],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Err("Unknown category. Refresh the library.".into());
    }
    apply_schema(&all, part)
}
pub(super) fn apply_schema(all: &BTreeMap<String, Rules>, part: &mut Part) -> Result<()> {
    if let Some(rules) = all.get(&part.category) {
        for (name, rule) in rules {
            if !rule.initial.is_empty() {
                part.values
                    .entry(name.clone())
                    .or_insert_with(|| rule.initial.clone());
            }
            rule.validate(part.values.get(name).map_or("", String::as_str))
                .map_err(|e| format!("{name}: {e}"))?;
            if part.values.get(name).is_none_or(String::is_empty) {
                // An empty measurement can still have an explicitly chosen unit.
                if part
                    .units
                    .get(name)
                    .is_some_and(|unit| !rule.units.contains(unit))
                {
                    return Err(format!("{name}: Unknown unit").into());
                }
                continue;
            }
            if let Some(first) = rule.units.first() {
                let unit = part
                    .units
                    .entry(name.clone())
                    .or_insert_with(|| first.clone());
                if !rule.units.contains(unit) {
                    return Err(format!("{name}: Unknown unit").into());
                }
            } else if part.units.contains_key(name) {
                return Err(format!("{name}: Unexpected unit").into());
            }
        }
    }
    for (signs, before) in [(&mut part.sign_before, true), (&mut part.sign_after, false)] {
        signs.retain(|k, v| {
            !v.is_empty() && part.values.get(k).is_some_and(|n| !n.trim().is_empty())
        });
        for (name, sign) in signs {
            let allowed = all
                .get(&part.category)
                .and_then(|rules| rules.get(name))
                .is_some_and(|rule| {
                    rule.kind == FieldKind::Number
                        && if before {
                            rule.allow_sign_before
                        } else {
                            rule.allow_sign_after
                        }
                });
            if !allowed || sign.trim() != sign || sign.chars().count() > 64 {
                return Err(format!("{name}: Invalid number sign").into());
            }
        }
    }
    if part.units.keys().any(|name| {
        !part.values.contains_key(name)
            && !all
                .get(&part.category)
                .is_some_and(|rules| rules.contains_key(name))
    }) {
        return Err("Unit without a field".into());
    }
    Ok(())
}
impl Library {
    pub fn category_rules(&self) -> Result<BTreeMap<String, Rules>> {
        schema(&self.db)
    }
    pub fn preview(&self, part: Part) -> Result<Part> {
        let mut part = Self::validate(part)?;
        let tx = self.db.unchecked_transaction()?;
        Self::check_card(&tx, &mut part)?;
        super::assets::check_crops(&part.photos, &part.crops)?;
        super::assets::Verified::default().check(Some(&self.root), &part.documents)?;
        for name in &part.photos {
            super::photos::verify(&self.root.join("images"), name)?;
        }
        Ok(part)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn renamed_fields_follow_descendants_without_losing_units_or_signs() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let mut parent=lib.save_entry(serde_json::from_value(json!({"kind":"category","id":-1,"revision":0,"name":"Parent","fields":["V"],"rules":{"V":{"kind":"number","units":["V"],"allowSignBefore":true}}}))?)?;
        lib.save_entry(serde_json::from_value(json!({"kind":"category","id":-1,"revision":0,"name":"Child","parent":parent.id,"fields":["Current"]}))?)?;
        lib.save_card(Part {
            id: -1,
            name: "Test".into(),
            category: "Child".into(),
            values: BTreeMap::from([("V".into(), "5".into())]),
            sign_before: BTreeMap::from([("V".into(), "≤".into())]),
            ..Default::default()
        })?;
        let rule = parent.rules.remove("V").unwrap();
        for name in ["Current", "Voltage"] {
            let mut next = parent.clone();
            next.fields = vec![name.into()];
            next.rules.insert(name.into(), rule.clone());
            next.field_renames.insert("V".into(), name.into());
            assert_eq!(lib.save_entry(next).is_ok(), name == "Voltage");
        }
        let part = &lib.cards()?[0];
        assert_eq!(part.values["Voltage"], "5");
        assert_eq!(part.units["Voltage"], "V");
        assert_eq!(part.sign_before["Voltage"], "≤");
        assert_eq!(part.revision, 2);
        Ok(())
    }
    #[test]
    fn configurable_range_pair_and_choice_rules() -> Result<()> {
        let range: Rule = serde_json::from_value(
            json!({"kind":"range","allowSingleValue":false,"orderedRange":false,"showSigns":true}),
        )?;
        range.validate("15 ... -5")?;
        assert!(range.validate("15").is_err());
        assert!(range.validate("15 ... NaN").is_err());
        let pair: Rule = serde_json::from_value(json!({"kind":"pair","requireBothValues":false}))?;
        pair.validate("0")?;
        assert!(pair.validate("1x").is_err());
        for kind in ["radio", "checkbox"] {
            let flexible: Rule = serde_json::from_value(
                json!({"kind":kind,"restrictChoices":false,"required":true}),
            )?;
            flexible.check()?;
            flexible.validate(if kind == "radio" { "New" } else { r#"["New"]"# })?;
            assert!(flexible.validate("").is_err());
        }
        assert_eq!(Rule::default(), serde_json::from_value(json!({}))?);
        Ok(())
    }

    #[test]
    fn signed_values_are_checked_on_preview_and_rule_changes() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let mut lib = Library::create(tmp.path())?;
        let mut category = lib.save_entry(serde_json::from_value(json!({
            "kind":"category","name":"Parts","id":-1,"revision":0,"fields":["Current"],
            "rules":{"Current":{"kind":"number","allowSignBefore":true,"showNoWhenEmpty":true}}
        }))?)?;
        let mut p = Part {
            id: -1,
            name: "Example".into(),
            category: "Parts".into(),
            ..Default::default()
        };
        assert!(lib.preview(p.clone())?.values.is_empty());
        p.values.insert("Current".into(), "0".into());
        p.sign_before.insert("Current".into(), "≤".into());
        p.sign_after.insert("Current".into(), "%".into());
        assert!(lib.preview(p.clone()).is_err());
        p.sign_after.clear();
        let preview = lib.preview(p)?;
        assert_eq!(preview.values["Current"], "0");
        let mut saved = lib.save_card(preview)?;
        category.rules.get_mut("Current").unwrap().allow_sign_before = false;
        assert!(lib.save_entry(category.clone()).is_err());
        saved.values.clear();
        assert!(lib.save_card(saved)?.sign_before.is_empty());
        lib.save_entry(category)?;
        Ok(())
    }
    #[test]
    fn typed_fields_reject_invalid_values_and_limits() -> Result<()> {
        for (kind, valid, invalid) in [
            ("number", "-2.5", "NaN"),
            ("range", "-20 ... 40", "10 ... 5"),
            ("pair", "3x2", "3x"),
            ("boolean", "false", "maybe"),
            ("radio", "Red", "Blue"),
            ("checkbox", r#"["Red"]"#, r#"["Blue"]"#),
            ("string", "short", ""),
            ("text", "line\nline", " "),
        ] {
            let mut value = json!({"kind":kind,"required":true});
            if matches!(kind, "radio" | "checkbox") {
                value["options"] = json!(["Red", "Green"]);
            }
            let rule: Rule = serde_json::from_value(value)?;
            rule.check()?;
            rule.validate(valid)?;
            assert!(rule.validate(invalid).is_err());
        }
        let rule: Rule =
            serde_json::from_value(json!({"kind":"number","min":"2","max":"5","initial":"9"}))?;
        assert!(rule.check().is_err());
        assert!(rule.validate("1").is_err());
        rule.validate("5")?;
        Ok(())
    }
    #[test]
    fn inherited_rules_apply_in_preview_save_and_restore() -> Result<()> {
        let root = tempfile::tempdir()?;
        let mut lib = Library::create(root.path())?;
        let parent=lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"name":"A","kind":"category","fields":["Voltage"],"rules":{"Voltage":{"kind":"number","units":["V","mV"],"initial":"5","required":true}}}))?)?;
        lib.save_entry(serde_json::from_value(
            json!({"id":-1,"revision":0,"name":"B","kind":"category","parent":parent.id}),
        )?)?;
        let part = Part {
            id: -1,
            name: "Sensor".into(),
            category: "B".into(),
            ..Default::default()
        };
        let mut preview = lib.preview(part.clone())?;
        assert_eq!(preview.values["Voltage"], "5");
        assert_eq!(preview.units["Voltage"], "V");
        assert!(lib.cards()?.is_empty());
        preview.units.insert("Voltage".into(), "kg".into());
        assert!(lib.save_card(preview).is_err());
        let mut saved = lib.save_card(part)?;
        saved.units.insert("Voltage".into(), "mV".into());
        saved.values.insert("Voltage".into(), "3300".into());
        lib.save_card(saved)?;
        let other=lib.save_entry(serde_json::from_value(json!({"id":-1,"revision":0,"name":"C","kind":"category","fields":["Voltage"],"rules":{"Voltage":{"kind":"number","units":["V"]}}}))?)?;
        let entries = lib.entries()?;
        let child = entries.iter().find(|row| row.name == "B").unwrap();
        let revisions = entries
            .iter()
            .map(|row| (row.id, row.revision))
            .collect::<Vec<_>>();
        assert!(
            lib.move_category(child.id, Some(other.id), &[child.id], &revisions)
                .is_err()
        );
        assert_eq!(
            lib.entries()?
                .iter()
                .find(|row| row.id == child.id)
                .unwrap()
                .parent,
            Some(parent.id)
        );
        let mut incompatible = parent.clone();
        incompatible.rules.get_mut("Voltage").unwrap().units = vec!["V".into()];
        assert!(lib.save_entry(incompatible).is_err());
        assert_eq!(lib.category_rules()?["B"]["Voltage"].units, ["V", "mV"]);
        let dest = tempfile::tempdir()?;
        let zip = lib.archive(dest.path())?;
        let restored = Library::open(&crate::archive::restore(&zip, dest.path())?)?;
        assert_eq!(
            restored.category_rules()?["B"]["Voltage"].kind,
            FieldKind::Number
        );
        assert_eq!(restored.cards()?[0].units["Voltage"], "mV");
        Ok(())
    }
}
