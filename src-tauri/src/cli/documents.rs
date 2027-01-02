use super::{
    photos::{Change, Target},
    *,
};
use diycat_core::documents::Edit;

#[derive(Subcommand)]
pub(super) enum Documents {
    /// List positions (starting at 1), keys, names, sizes and owner revision
    List(Target),
    /// Attach a local PDF, TXT, kicad_sch or kicad_pcb. Limit 16 files and 16 MiB total.
    Add {
        #[command(flatten)]
        change: Change,
        #[arg(long)]
        file: PathBuf,
    },
    /// Detach one link. Retain shared files and component history.
    Remove {
        #[command(flatten)]
        change: Change,
        position: usize,
    },
    /// Immediately save a verified copy to a new file outside the library
    Export {
        #[command(flatten)]
        target: Target,
        position: usize,
        #[arg(long)]
        revision: i64,
        #[arg(long)]
        output: PathBuf,
    },
}

pub(super) fn run(catalog: Catalog<'_>, cmd: Documents) -> Result<Value> {
    if let Documents::List(target) = cmd {
        return catalog.open(true)?.documents(target.owner());
    }
    let _guard = backup::lock(catalog.file)?;
    let (change, edit) = match cmd {
        Documents::Export {
            target,
            position,
            revision,
            output,
        } => {
            return catalog.open(true)?.export_linked_document(
                target.owner(),
                revision,
                position,
                &output,
            );
        }
        Documents::Remove { change, position } => (change, Edit::Remove(position)),
        Documents::Add { change, file } => (change, Edit::Add(file)),
        Documents::List(_) => unreachable!(),
    };
    catalog.mutate(change.confirm.is_none(), |lib| {
        lib.edit_document(
            change.target.owner(),
            change.revision,
            edit,
            change.confirm.as_deref(),
        )
    })
}
