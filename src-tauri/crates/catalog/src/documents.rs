//! Operate on a verified owner's document links. Never accept storage keys from the CLI.
use crate::{
    Document, Library, Result, assets,
    gallery::{Owner, Subject},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

#[derive(Serialize)]
pub enum Edit {
    Add(PathBuf),
    Remove(usize),
}

fn source(path: &Path) -> Result<(Document, Vec<u8>)> {
    let invalid = "Choose a regular document up to 16 MiB";
    let meta = path.symlink_metadata()?;
    if !meta.is_file() || !(1..=assets::MAX).contains(&meta.len()) {
        return Err(invalid.into());
    }
    let file = fs::File::open(path)?;
    let opened = file.metadata()?;
    if !opened.is_file() || (meta.dev(), meta.ino()) != (opened.dev(), opened.ino()) {
        return Err(invalid.into());
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    file.take(assets::MAX + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 != meta.len() {
        return Err("Source changed. Review again.".into());
    }
    let digest = Sha256::digest(&bytes).to_vec();
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or(invalid)?
        .to_owned();
    let key = format!("data:;base64,{}", STANDARD.encode(bytes));
    Ok((
        Document {
            name,
            size: meta.len(),
            key,
        },
        digest,
    ))
}

impl Subject {
    fn docs(&self) -> &[Document] {
        match self {
            Self::Component(p) => &p.documents,
            Self::Project(p) => &p.documents,
        }
    }
    fn documents_view(&self) -> Value {
        let (kind, id, revision, ..) = self.fields();
        let documents: Vec<_> = self
            .docs()
            .iter()
            .enumerate()
            .map(|(i, d)| json!({"position":i+1,"name":d.name,"key":d.key,"size":d.size}))
            .collect();
        json!({"kind":kind,"id":id,"revision":revision,"documents":documents})
    }
}

impl Library {
    pub fn documents(&self, owner: Owner) -> Result<Value> {
        Ok(Subject::read(&self.db, owner)?.documents_view())
    }
    pub fn edit_document(
        &mut self,
        owner: Owner,
        revision: i64,
        edit: Edit,
        confirm: Option<&str>,
    ) -> Result<Value> {
        let (addition, digest) = match &edit {
            Edit::Add(file) => {
                let (doc, hash) = source(file)?;
                (Some(doc), Some(hash))
            }
            Edit::Remove(_) => (None, None),
        };
        self.reviewed(
            ("documents", owner, revision, &edit, digest),
            confirm,
            |tx, root, imports| {
                let mut item = Subject::read(tx, owner)?;
                item.require_revision(revision)?;
                let before = item.documents_view();
                let list = match &mut item {
                    Subject::Component(p) => &mut p.documents,
                    Subject::Project(p) => &mut p.documents,
                };
                match &edit {
                    Edit::Add(_) => list.push(addition.ok_or("Missing document")?),
                    Edit::Remove(pos) => {
                        if !(1..=list.len()).contains(pos) {
                            return Err("Unknown document position".into());
                        }
                        list.remove(pos - 1);
                    }
                }
                let after = item.save(tx, root, imports)?.documents_view();
                Ok(json!({"operation":"documents","before":before,"after":after}))
            },
        )
    }

    pub fn export_linked_document(
        &self,
        owner: Owner,
        revision: i64,
        position: usize,
        output: &Path,
    ) -> Result<Value> {
        let item = Subject::read(&self.db, owner)?;
        item.require_revision(revision)?;
        let doc = position
            .checked_sub(1)
            .and_then(|p| item.docs().get(p))
            .ok_or("Unknown document position")?;
        let dest = std::path::absolute(output)?;
        self.export_document(doc, &dest)?;
        Ok(json!({"position":position,"size":doc.size,"key":doc.key,"output":dest}))
    }
}
