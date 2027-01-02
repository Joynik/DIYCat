use diycat_core::{Entry, Library, Part, Result};
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};
pub(super) use tauri::ipc::InvokeResponseBody as Reply;

#[derive(Serialize)]
pub(super) struct Snapshot {
    path: PathBuf,
    uuid: String,
    revision: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) warning: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) name: Option<String>,
    parts: Vec<Part>,
    entries: Vec<Entry>,
}

impl Snapshot {
    pub(super) fn read(root: &Path, library: &Library) -> Result<Self> {
        let (revision, parts, entries) = library.snapshot()?;
        Ok(Self {
            path: root.to_owned(),
            uuid: library.uuid()?,
            revision,
            name: None,
            warning: None,
            parts,
            entries,
        })
    }

    pub(super) fn reply(&self) -> Result<Reply> {
        encode(self, self.parts.len())
    }
}

// Write directly from typed records. Tauri forwards Json without building a second JSON tree.
fn encode(data: &impl Serialize, count: usize) -> Result<Reply> {
    // Typical compact card size on the large fixture. Only the initial reservation is capped.
    let hint = count
        .saturating_mul(750)
        .saturating_add(1024)
        .min(16 * 1024 * 1024);
    let mut bytes = Vec::new();
    bytes.try_reserve_exact(hint)?;
    serde_json::to_writer(&mut bytes, data)?;
    Ok(Reply::Json(String::from_utf8(bytes)?))
}

pub(super) fn with_library(metadata: Value, library: Option<Snapshot>) -> Result<Reply> {
    #[derive(Serialize)]
    struct Response {
        #[serde(flatten)]
        metadata: Value,
        library: Option<Snapshot>,
    }
    let count = library.as_ref().map_or(0, |s| s.parts.len());
    encode(&Response { metadata, library }, count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn decode(reply: Reply) -> Result<Value> {
        let Reply::Json(text) = reply else {
            panic!("Expected JSON")
        };
        Ok(serde_json::from_str(&text)?)
    }

    #[test]
    fn catalog_replies_preserve_the_wire_format_and_long_fields() -> Result<()> {
        let part = Part {
            name: "Деталь \"A\"\n".repeat(1024),
            ..Default::default()
        };
        let expected =
            json!({"path":"example","uuid":"abc","revision":"r","parts":[part],"entries":[]});
        let state = Snapshot {
            name: None,
            warning: None,
            path: "example".into(),
            uuid: "abc".into(),
            revision: "r".into(),
            parts: vec![part],
            entries: vec![],
        };
        assert_eq!(decode(state.reply()?)?, expected);
        let nested = with_library(json!({"saved": 5}), Some(state))?;
        assert_eq!(decode(nested)?, json!({"saved":5,"library":expected}));
        assert_eq!(
            decode(with_library(json!({"last":null}), None)?)?,
            json!({"last":null,"library":null})
        );
        Ok(())
    }
}
