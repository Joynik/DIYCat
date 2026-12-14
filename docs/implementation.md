# How DIYCat works

## Build and test on macOS

DIYCat uses Tauri 2, React and Mantine. Install Rust, Bun and the Xcode command line tools. From the
repository root, run the following commands.

```sh
bun install --frozen-lockfile
bunx --no-install tauri build --debug --bundles app
```

The debug app is in `src-tauri/target/debug/bundle/macos/`. With mise installed, use
`mise run start` for development. Run `bun test tests/catalog.test.ts` for catalog filter tests.

## Architecture

```text
React and Mantine → Tauri ─┐
                           ├→ Rust core → SQLite and local files
Bundled CLI ───────────────┘
```

The Rust core validates data and calculates stock for both clients. Each library contains its
database, photos and attachments. A database dump alone cannot restore the complete library.

In demo mode, the window keeps sample data from `src/catalog.ts` in memory. For a local library,
`src/storage.ts` invokes Tauri commands that pass cards to `src-tauri/crates/catalog`. When
reopening a library, the core opens SQLite without the create flag. It stops if the path is
unavailable or the library identifier has changed.

## Window startup

Tauri creates a hidden main window. The client requests settings and the library concurrently. After
React commits the initial view or settings error, the client waits for two animation frame callbacks
before asking Rust to show the window. If WebKit suspends frame callbacks, the client flushes layout
after 250 ms and requests display. Photos continue loading on demand. The initial focus uses the
loaded snapshot. After losing focus, the window refreshes on return when no edit or write is in
progress.

## Card revisions and photos

The core checks the revision, updates the card and records its history in one SQLite transaction. It
stores photos in `images/` using filenames derived from SHA-256.

On import, the core applies the photo orientation, limits the longest side to 2,000 pixels and
encodes the result as WebP. The original file stays untouched. The catalog requests visible photos
by filename. The core verifies each digest and generates previews up to 320 pixels across. If an
import fails, it removes the new files.

## Settings and diagnostics

DIYCat stores the library location and interface settings in a single TOML file. Rust validates the
settings, writes a temporary file in the same directory and atomically replaces the previous file.

Diagnostics record the Unix timestamp, app version, operation and error category. Logs exclude card
contents, raw error messages and paths. The WebView uses private browsing mode. macOS manages its
own system logs and caches.

## Stock movements

SQLite schema version 2 stores projects, purchases, expenses, notes and user categories in
`entries`. Each line in `positions` has a movement direction. A receipt adds units and an expense
subtracts them. Orders and project plans leave stock unchanged.

The `stock` view groups movements by component. When a record changes, the core replaces its lines
in one transaction and checks for negative balances. Before upgrading a version 1 database, it saves
a SQLite snapshot beside the original. Photos remain unchanged.

## Legacy stock calculations

The archived Django implementation calculates `Product.quantity` from transactions in
`old/catalog/models.py`. The legacy source is local and excluded from the public repository.
Purchase status determines which items have arrived.

```text
Stock = legacy batches + received purchase items − actual project expenses
```

Exclude planned project requirements. During migration, count each delivery once, even if a legacy
batch and a purchase line both describe it.

### Verify migration calculations

Use an isolated in-memory SQLite database with synthetic records. Two units from an old batch plus
five received units minus three used units must leave four. Adding a pending delivery or a planned
requirement must leave the result unchanged. Never test against a working library or a copy of it.

## Library snapshots

The core uses `VACUUM INTO` to take a consistent snapshot. It extracts the archive into a temporary
directory and checks file digests, SQLite integrity and foreign keys before publishing the ZIP.

The writer lock lives at `~/.config/diycat/engine/writer.lock`. The `backup` section of the TOML
file tracks created archives. Selecting another destination starts a new list. Google Drive handles
cloud synchronization.

## Changes in 0.2.0

### Category hierarchy

The `parent` field stores the local ID of the parent category. A category without a parent sits at
the top level. The core validates the parent chain inside a SQLite transaction. The editor and CLI
combine fields from root to leaf, keeping the first occurrence of each name. Backups preserve these
relationships in the database.

After 0.4.0 the core checks category names per parent on save and move. It checks local field names
per category. Both checks ignore case. The first category keeps its original text key. On a
collision the core assigns a separate `categoryKey` using the entry ID and checks for existing keys
and cards. Moving a branch preserves its keys. Renaming a category updates linked cards and their
revisions in the same transaction. CSV uses slugs to resolve local keys.

### Interrupted photo imports

For a new WebP image, the core creates a temporary file in the library root and a hard link in
`images/`. After committing the card, it removes the temporary link. On reopening the library, it
processes remaining links inside a write transaction.

If a card or its history references the image, the file stays in `images/`. Otherwise, the core
removes the image only after confirming that both links point to the same file. It leaves unrelated
photos alone.

### Category specifications

Category documents store field order in `fields` and definitions in `rules`. Missing definitions
resolve to optional short text. Cards store string values and a separate `units` map. Both maps use
field names as keys. Existing documents require no rewrite.

The Rust core resolves ancestors from the root and takes the first definition of each name. It
applies defaults to absent keys and validates the result in previews and saves. Category edits
recheck stored values in affected categories inside the same SQLite transaction. A conflict rolls
back the edit without rewriting cards or their history.

### Reference lists and project images

Each reference list is a revision-checked entry of kind `reference`. Its permanent name selects the
destination control. Its ordered `fields` array contains suggestions. The core checks list identity
and case-insensitive uniqueness inside the write transaction. Records store selected strings
independently of the suggestion list.

Project entries use an ordered `photos` array of WebP filenames. The first image is the cover. The
component and project editors share a gallery. Both use the same content-addressed image store.
Recovery checks project references before removing an interrupted import. Older project documents
default to an empty gallery. Backups include the SQLite entries and the images directory.

### CSV exchange

The desktop reads a selected UTF-8 file into memory. The Rust core parses comma-delimited records,
recognizes the two legacy product help rows and validates the batch inside an immediate SQLite
transaction. Preview rolls the transaction back. Confirmation repeats validation and commits only
when the SHA-256 digest of the scope, source, library UUID and record revisions matches the preview.
New component revisions use the same history and validation paths as editor changes.

Imported records retain their slug. Native records use a stable identifier derived from the library
UUID and row ID. A duplicate component starts with an empty slug. Category activation is preserved
as metadata for CSV exchange. The desktop exports parent categories first and writes new files via a
temporary file in the selected directory without replacing existing files.

### Purchase lines

Each purchase document preserves individual line IDs, prices, exchange rates, links and delivery
details. Identical components may appear on multiple purchase lines. The SQLite positions table
aggregates quantities by order and component within the existing save transaction. Replacing the
previous positions prevents repeated saves from increasing stock twice. Project and expense lines
still require unique components. The reserved code `received` and configured receipt stages post
stock. Editing receipt stages recalculates purchase movements in the same transaction and rejects
negative balances.

### Guarded deletion

The desktop sends the library UUID, record kind, ID, revision and reviewed stock balances. The core
checks links and receipt quantities in an immediate SQLite transaction. Each receipt uses the
aggregated quantities in positions. A mismatch rolls back the entire transaction, including any
component history changes.

The first successful deletion creates a single removal_state row. It records the highest deleted IDs
in the component and entry sequences and a deletion counter. New records skip deleted IDs. The
counter invalidates CSV previews and changes the backup fingerprint even if creating and deleting
records restores the previous revision counts. The database snapshot includes this row.

## Note order (after 0.3.0)

The optional SQLite document field `noteOrder` defaults to zero. New and unranked notes appear first
in descending ID order. The desktop sends the complete ordered list of note IDs and revisions to
`reorder_notes`. An immediate transaction checks the list against the current library and assigns
one-based ranks. Only changed ranks advance revisions. Ordinary edits preserve the stored rank.

## Desktop error messages

Rust maps failures to short codes in `src-tauri/src/fault.rs`. For example, a rejected unit can
carry a CSV row and field name. The desktop renders these codes with `src/errors.ts` using the
current interface language. When preferences cannot load, startup uses the system language.
Unrecognized failures get a generic translated message. Diagnostics keep only the operation and safe
error category. The CLI keeps its existing JSON format.

## Category tree (after 0.3.0)

Drag and drop and the keyboard-accessible move dialog share the same `move_category` command. Both
send the source ID, the destination parent (null for the root), the complete destination sibling
order and the revisions of all categories. Pagination only affects the view.

An immediate SQLite transaction checks the revision map, parent chain and sibling membership. It
writes one-based `categoryOrder` values and advances revisions only for changed rows. Descendants
retain their parent IDs. A change of parent also triggers validation of existing component
specifications against the new inheritance chain. A conflict rolls back the whole move.

## Desktop equivalents of web workflows

- The local profile supplies the display name, email and avatar. The desktop has no server login,
  administrator roles or shared account database.
- SQLite stores the catalog and its reference lists. The library folder holds photos. Media checks
  include historical references before offering cleanup of unused files.
- ZIP snapshots replace remote database and photo synchronization. Google Drive can sync the backup
  folder. Keep the working database outside that folder.
- The editor, CLI and CSV importer use the same component status default. Purchase records retain
  their original costs when exchange rates change.

## Verify exchange-rate providers

From `src-tauri`, run the optional network test with the following command.

```sh
cargo test --offline --locked --workspace live_rate_providers -- --ignored
```

The offline flag applies to Cargo dependency resolution. The test itself requests public quotes from
the National Bank of Ukraine and checks USD and EUR cash rates from Minfin. It sends no library
data. The default test suite skips this check so it can run without network access.
