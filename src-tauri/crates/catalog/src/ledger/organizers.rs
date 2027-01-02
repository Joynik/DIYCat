use super::{Entry, Kind, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Organizer {
    name: String,
    rows: u8,
    columns: u8,
    bins: Vec<String>,
}

fn valid(value: &str, seen: &mut BTreeSet<String>) -> bool {
    !value.is_empty()
        && value.trim() == value
        && value.chars().count() <= 120
        && seen.insert(value.to_lowercase())
}

impl Entry {
    pub(crate) fn check_organizers(&self) -> Result<()> {
        let layout = self.kind == Kind::Reference && self.name == "organizers";
        if !layout && self.organizers.is_empty() {
            return Ok(());
        }
        let mut names = BTreeSet::new();
        let mut locations = BTreeSet::new();
        if !layout
            || !self.fields.is_empty()
            || self.organizers.len() > 64
            || self.organizers.iter().any(|o| {
                !valid(&o.name, &mut names)
                    || !(1..=12).contains(&o.rows)
                    || !(1..=12).contains(&o.columns)
                    || o.bins.len() != usize::from(o.rows) * usize::from(o.columns)
                    || o.bins
                        .iter()
                        .any(|v| !v.is_empty() && !valid(v, &mut locations))
            })
        {
            return Err("Invalid organizer layout".into());
        }
        Ok(())
    }
}
