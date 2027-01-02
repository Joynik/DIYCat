//! Only content-addressed WebP files managed by this library are eligible for cleanup.
use super::{Library, Result};
use rusqlite::TransactionBehavior;
use std::{collections::BTreeSet, fs};

#[derive(Debug, serde::Serialize)]
pub struct MediaReport {
    pub referenced: usize,
    pub broken: Vec<String>,
    pub unused: Vec<String>,
    pub removed: usize,
}

pub(super) fn references(tx: &rusqlite::Connection) -> Result<BTreeSet<String>> {
    Ok(tx
        .prepare(
            "SELECT value FROM components,json_each(document,'$.photos')
 UNION SELECT value FROM changes,json_each(document,'$.photos')
 UNION SELECT value FROM entries,json_each(document,'$.photos')",
        )?
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<BTreeSet<_>>>()?)
}
impl Library {
    pub fn inspect_media(&mut self, confirmed: Option<&[String]>) -> Result<MediaReport> {
        self.inspect_media_at(confirmed, None)
    }
    pub fn inspect_media_at(
        &mut self,
        confirmed: Option<&[String]>,
        remote: Option<&str>,
    ) -> Result<MediaReport> {
        let dir = self.root.join("images");
        if !dir.symlink_metadata()?.is_dir() {
            return Err("Invalid image directory".into());
        }
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if let Some(expected) = remote
            && super::replica::digest(&super::replica::snapshot(&tx)?) != expected
        {
            return Err("Remote catalog changed".into());
        }
        let names = references(&tx)?;
        let mut broken = Vec::new();
        let mut unused = Vec::new();
        for name in &names {
            if super::photos::verify(&dir, name).is_err() {
                broken.push(name.clone());
            }
        }
        let mut documents = BTreeSet::new();
        let mut verified = super::assets::Verified::default();
        let mut query = tx.prepare(
            "SELECT value FROM components,json_each(document,'$.documents')
             UNION SELECT value FROM changes,json_each(document,'$.documents')
             UNION SELECT value FROM entries,json_each(document,'$.documents')",
        )?;
        for raw in query.query_map([], |r| r.get::<_, String>(0))? {
            let doc: super::Document = serde_json::from_str(&raw?)?;
            if verified
                .check(Some(&self.root), std::slice::from_ref(&doc))
                .is_err()
            {
                broken.push(doc.key.clone());
            }
            documents.insert(doc.key);
        }
        drop(query);
        broken.sort();
        broken.dedup();
        for file in fs::read_dir(&dir)? {
            let file = file?;
            let Some(name) = file.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if !names.contains(&name)
                && file.file_type()?.is_file()
                && super::photos::verify(&dir, &name).is_ok()
            {
                unused.push(name);
            }
        }
        unused.sort();
        let mut removed = 0;
        if let Some(expected) = confirmed {
            if expected != unused || !broken.is_empty() {
                return Err("Image list changed or damaged. Check images again.".into());
            }
            for name in &unused {
                fs::remove_file(dir.join(name))?;
                removed += 1;
            }
            unused.clear();
        }
        tx.commit()?;
        Ok(MediaReport {
            referenced: names.len() + documents.len(),
            broken,
            unused,
            removed,
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use base64::{Engine, engine::general_purpose::STANDARD};
    #[test]
    fn cleanup_protects_history_and_rechecks_orphans() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut lib = Library::create(dir.path())?;
        let image = |size| -> Result<String> {
            let mut bytes = std::io::Cursor::new(Vec::new());
            image::DynamicImage::new_rgb8(size, size)
                .write_to(&mut bytes, image::ImageFormat::Png)?;
            Ok(format!(
                "data:image/png;base64,{}",
                STANDARD.encode(bytes.into_inner())
            ))
        };
        let mut card = lib.save_card(crate::Part {
            id: -1,
            name: "Test".into(),
            category: "Lab".into(),
            photos: vec![image(2)?],
            ..Default::default()
        })?;
        let old = lib.cards()?[0].photos[0].clone();
        card.photos.clear();
        lib.save_card(card)?;
        let mut project: crate::Entry = serde_json::from_value(
            serde_json::json!({"id":-1,"revision":0,"name":"Demo","kind":"project","photos":[image(3)?]}),
        )?;
        project = lib.save_entry(project)?;
        let used = project.photos.clone();
        assert!(lib.inspect_media(Some(&used)).is_err());
        project.photos.clear();
        lib.save_entry(project)?;
        let report = lib.inspect_media(None)?;
        assert_eq!(report.unused, used);
        let images = dir.path().join("images");
        fs::write(images.join("manual.webp"), b"manual")?;
        let latest = crate::replica::digest(&lib.replica()?);
        assert!(
            lib.inspect_media_at(Some(&used), Some("newer-remote-revision"))
                .is_err()
        );
        assert!(images.join(&used[0]).is_file());
        assert_eq!(lib.inspect_media_at(Some(&used), Some(&latest))?.removed, 1);
        assert!(images.join("manual.webp").exists());
        assert!(images.join(&old).exists());
        fs::write(images.join(&old), b"damaged")?;
        assert_eq!(lib.inspect_media(None)?.broken, vec![old]);
        Ok(())
    }
}
