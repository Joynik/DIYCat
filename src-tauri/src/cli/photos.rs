use super::*;
use clap::{Args, ValueEnum};
use diycat_core::gallery::{Edit, Owner};

#[derive(Clone, Copy, ValueEnum)]
enum Kind {
    Component,
    Project,
}

#[derive(Args)]
pub(super) struct Target {
    kind: Kind,
    id: i64,
}

impl Target {
    pub(super) fn owner(&self) -> Owner {
        match self.kind {
            Kind::Component => Owner::Component(self.id),
            Kind::Project => Owner::Project(self.id),
        }
    }
}

#[derive(Args)]
pub(super) struct Change {
    #[command(flatten)]
    pub(super) target: Target,
    /// Current revision from the list
    #[arg(long)]
    pub(super) revision: i64,
    /// Omit to preview. Repeat the complete command with the returned token to save.
    #[arg(long)]
    pub(super) confirm: Option<String>,
}

#[derive(Subcommand)]
pub(super) enum Photos {
    /// Inspect photo keys, positions (starting at 1), cover and crop bounds
    List(Target),
    /// Append a local PNG, JPEG or WebP up to 36 MiB
    Add {
        #[command(flatten)]
        change: Change,
        #[arg(long)]
        file: PathBuf,
    },
    /// Move a photo with its crop. Move to position 1 to set the cover.
    Move {
        #[command(flatten)]
        change: Change,
        position: usize,
        to: usize,
    },
    /// Set reversible bounds in whole percentages (0 to 100, minimum span 5)
    Crop {
        #[command(flatten)]
        change: Change,
        position: usize,
        #[arg(long)]
        left: u8,
        #[arg(long)]
        top: u8,
        #[arg(long)]
        right: u8,
        #[arg(long)]
        bottom: u8,
    },
    /// Reset the crop without replacing the photo
    Reset {
        #[command(flatten)]
        change: Change,
        position: usize,
    },
    /// Detach one photo from the selected gallery
    Remove {
        #[command(flatten)]
        change: Change,
        position: usize,
    },
    /// Write the current view to a new .webp file outside the library
    Export {
        #[command(flatten)]
        target: Target,
        position: usize,
        #[arg(long)]
        revision: i64,
        #[arg(long)]
        output: PathBuf,
        /// Export the stored WebP without applying its crop
        #[arg(long)]
        uncropped: bool,
    },
}

pub(super) fn run(catalog: Catalog<'_>, cmd: Photos) -> Result<Value> {
    let (change, edit) = match cmd {
        Photos::List(target) => return catalog.open(true)?.gallery(target.owner()),
        Photos::Export {
            target,
            position,
            revision,
            output,
            uncropped,
        } => {
            let _guard = backup::lock(catalog.file)?;
            return catalog.open(true)?.export_photo(
                target.owner(),
                revision,
                position,
                &output,
                uncropped,
            );
        }
        Photos::Add { change, file } => (change, Edit::Add(file)),
        Photos::Move {
            change,
            position,
            to,
        } => (change, Edit::Move(position, to)),
        Photos::Remove { change, position } => (change, Edit::Remove(position)),
        Photos::Reset { change, position } => (change, Edit::Reset(position)),
        Photos::Crop {
            change,
            position,
            left,
            top,
            right,
            bottom,
        } => {
            let bounds = diycat_core::Crop::new(left, top, right, bottom)?;
            (change, Edit::Crop(position, bounds))
        }
    };
    let _guard = backup::lock(catalog.file)?;
    catalog.mutate(change.confirm.is_none(), |lib| {
        lib.edit_gallery(
            change.target.owner(),
            change.revision,
            edit,
            change.confirm.as_deref(),
        )
    })
}
