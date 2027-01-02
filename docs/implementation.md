# How DIYCat works

## Build and test on macOS

DIYCat uses Tauri, React and Mantine. Install Rust, Bun and the Xcode command line tools. From the
repository root, run the following commands.

```sh
bun install --frozen-lockfile
bunx --no-install tauri build --bundles app --target aarch64-apple-darwin -- --locked
```

Use the bundle path printed by Tauri. Cargo can place the build outside the repository. For a local
ad hoc signature, set `app` to the full path to the freshly built bundle and run these commands.

```sh
codesign --force --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"
"$app/Contents/MacOS/diycat" --help
```

Use `mise run start` for development. See the [workflow checks](catalog-audit.md) for the test suite
and native probes.

## Architecture

```text
React and Mantine → Tauri ─┐
                           ├→ Rust core → SQLite and local files
Bundled CLI ───────────────┘
```

### Optional providers

The desktop service command checks the expected library before changing settings. Its read response
contains the endpoint and mode only. Disabled storage profiles retain their endpoint and Keychain
account in `settings.toml`. Only the same library location and endpoint can reuse those credentials.
Desktop and CLI storage operations ignore disabled profiles. The Minfin API and page use different
market quotes. Both return integers scaled by 10,000.

```text
SQLite rows → In-memory edit → Conditional libSQL update → Local commit
Desktop image → WebP digest → Authenticated Cloudinary asset
```

The libSQL HTTP pipeline stores one row per library UUID in `diycat_catalogs`. The payload is a JSON
snapshot of catalog tables, limited to 12 MiB. It excludes attachments. Every remote write transfers
the snapshot and checks the previous digest. A failed conditional update rolls back the SQLite
transaction. A confirmed rejection also removes newly staged files. If the server response is lost,
DIYCat keeps these files because a later pull may reference them. This can leave unused files if the
server did not apply the write. Reloading validates documents and stock movements in a temporary
database before replacing an unchanged local copy. CLI reads use local data. Opening a different
library folder requires a separate provider selection. Cloudinary downloads run outside the writer
lock. Before caching a photo, DIYCat checks the selected library and the requested digest.

The Rust core validates data and calculates stock for both clients. Each library contains its
database, photos and attachments. A database dump alone cannot restore the complete library.

In demo mode, the window keeps sample data from `src/catalog.ts` in memory. For a local library,
`src/storage.ts` invokes Tauri commands that pass cards to `src-tauri/crates/catalog`. When
reopening a library, the core opens SQLite without the create flag. It stops if the path is
unavailable or the library identifier has changed.

## Desktop window and navigation

The main window composes hooks in `src/window`. The session hook serializes writes and tracks the
selected library. Navigation, catalog queries and journal operations have separate hooks.
Components, projects and purchase orders compose the same header, search, filters, result list,
selection and inspector from `src/Browse.tsx`. Shared appearance lives in `src/ui.tsx` and
`src/browse.css`. Table and card modes render the same record control.

```text
Window → Catalog or journal → Results and inspector → Editor → Rust transaction
```

The desktop reads the revision, cards, balances and entries in one SQLite snapshot. Writers take the
process-shared lock and compare the expected location and library UUID. Component, entry and batch
note saves also check the snapshot revision. A conflicting write leaves the draft available. The
client offers a reload after the user closes the editor. It ignores obsolete check results.
Switching to a verified copy updates settings once.

SQLite supplies a row count for the initial card vector capacity, capped at 32 MiB. Desktop commands
serialize typed snapshots directly into a JSON reply on a worker thread. The initial buffer hint
uses 750 bytes per card plus 1 KiB, capped at 16 MiB. Both allocations can grow if needed. These
hints do not limit record counts, fields or the size of a reply.

Card saves return image filenames. The thumbnail queue shares requests by library UUID, path,
filename and crop and runs at most three concurrently. The cache retains at most 96 entries and 8
MiB of encoded ASCII data. Decoded images, full-size previews and WebKit allocations are separate.
Inspectors, editors and detail views request thumbnails. Only explicit enlargement requests the
stored original for display. Each immutable array of cards shares a lookup index via a weak map.
Changing the array invalidates that index without retaining old snapshots.

The desktop shares one grid between the catalog and at most one other view. Projects, purchases and
settings replace each other. The hidden view stays in layout with hidden visibility and `inert`.
Shortcuts ignore inactive views. Editing a component, switching libraries or visiting an unrelated
section releases the other view. The theme provider sits above navigation. Closed dialogs release
their contents.

Settings keeps the Interface and Library panels in layout. Their inactive controls occupy no space
and cannot receive input. Other panels and photo inspection results unmount on exit. Normal entry
selects Interface. CSV shortcuts select the requested import. The Library panel requests fresh
folder metadata on each visit. Its remembered folders remain disabled until that request succeeds.
See the [background memory measurements](catalog-audit.md#repeat-the-navigation-probe).

A single revision-checked `organizers` reference holds up to 64 named layouts. Each stores 1–12
rows, 1–12 columns and row-major location strings. Empty strings mark unassigned bins. Storage codes
must be unique ignoring case across all layouts. Editing layouts never rewrites component records.

CSV parsing, duplicate checks and writes share one batch plan. Name and article counts update inside
the transaction. The exporter checks the row limit before output and caps encoded bytes. Purchase
lines use integer minor units and rates scaled by 10,000. The client uses BigInt for products. Rust
checks multiplication and rejects results outside the safe JavaScript integer range.

### Saving and retrying

`useLibrarySession` marks a write as pending before awaiting the backend. Repeated clicks in the
same event cycle cannot start a second save. A rejected component save leaves the draft open. The
editor uses the revision returned by a successful save for the next change.

## Window startup

Tauri creates a hidden main window. The client requests settings and the library concurrently. After
React commits the initial view or settings error, the client waits for two animation frame callbacks
before asking Rust to show the window. If WebKit suspends frame callbacks, the client flushes layout
after 250 ms and requests display. Photos continue loading on demand. The initial focus uses the
loaded snapshot. A read-only command compares the active path, UUID and revision on focus and every
ten seconds while visible. The app requests the full snapshot only when the user accepts the reload.

## Card revisions and photos

The core checks the revision, updates the card and records its history in one SQLite transaction. It
stores photos in `images/` using filenames derived from SHA-256.

On import, the core applies the photo orientation, limits the longest side to 2,000 pixels and
encodes the result as WebP. The original file stays untouched. The catalog requests visible photos
by library identity and filename. The core verifies each digest and generates previews up to 320
pixels across. An unconfirmed remote write keeps newly staged files until its outcome is known.

### Media links and revision history

The optional `crops` and `documents` fields live in component and project JSON. The desktop
retrieves up to 20 revisions plus one predecessor in descending order. The extra row supports a
comparison at the page boundary. History reads and document exports check the active path and UUID.
The card and record patch commands reject direct file edits. Dedicated photo commands preserve links
and reversible crop bounds. Component photo changes use the regular history path.

Each crop uses integer percentages from the top left. Each axis keeps at least 5 percent of the
photo. Crops follow their photos through sorting, removal and deduplication. Rust crops before
resizing thumbnails. The browser previews draft changes locally. The stored WebP never changes.

Document links store the display name, byte count and a SHA-256 key with a format extension. PDF
files go into `datasheets/`. UTF-8 text and KiCad schematic and board files go into `attachments/`.
These files remain byte-for-byte copies. Validation covers size, filename, format indicators and
checksum. It does not parse complete PDF or KiCad documents. The application exports files without
opening them. A confirmed rejection removes newly staged files. Crash recovery checks current
records and component history before unlinking any staging target.

ZIP validation checks crop bounds and resolves each referenced document, including earlier card
versions. Unlinking keeps the file on disk. The photo cleanup tool only manages WebP images.

## Settings and diagnostics

DIYCat stores the library location and interface settings in a single TOML file. Rust validates the
settings, writes a temporary file in the same directory and atomically replaces the previous file.

Diagnostics record the Unix timestamp, app version, operation and error category. Logs exclude card
contents, raw error messages and paths. The WebView uses private browsing mode. macOS manages its
own system logs and caches.

## Stock movements

SQLite stores projects, purchases, expenses, notes and user categories in `entries`. Each line in
`positions` has a movement direction. A receipt adds units and an expense subtracts them. Pending
orders and project plans leave stock unchanged.

The `stock` view groups movements by component. When a record changes, the core replaces its lines
in one transaction and checks for negative balances. Older schemas are rejected on open.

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

Run the file-backed offline rehearsal from `src-tauri`. It uses the desktop settings reader, catalog
core and archive verifier. Every directory comes from a temporary test directory.

```sh
cargo test --locked --workspace rehearsal -- --nocapture
```

```text
Generated rows → (model, source ID) map → Temporary library → ZIP → Fresh restore
```

Two runs each produced two cards and 16 ledger entries. Each run compared two receipt previews
before writing. The restored copy passed the same checks and rejected replay of the receipt.

| Check | Expected result |
| --- | --- |
| Board | 5 standalone + 6 delivered − 2 used = 9. Exclude 12 planned and 25 ordered. |
| Probe | 3 delivered − 1 used = 2. |
| Received order | 6 × 51.00 UAH + 3 × 25.00 UAH = 381.00 UAH. The original 1.25 USD survives. |
| Historical rate | Missing rate produces a warning. A separate fixture preserves 40.80 UAH per USD. |
| Identity | Matching names and articles keep distinct source IDs, slugs, links and balances. |
| Structure | Category rank, inherited defaults, ordered options, units, signs, delivery rules, layout and note order survive. |
| Photos | Two generated images, cover order and a shared project image survive. Missing and damaged files prevent backup. |

Unknown links, repeated source keys, bad media and insufficient stock discard the entire staging
directory. Interface preferences round-trip separately with no selected library. The fixtures
exercise mapped records. They do not read Django, remote exports or any personal profile. Personal
transfer is a separate, explicitly authorized session using ordinary CLI operations.

A comparison build isolates its settings and diagnostics under `engine/comparison`. The desktop and
CLI select that directory at compile time. The `init` command holds the writer and settings locks.
It requires an empty directory and refuses to overwrite a configured profile. Only interface
preferences may be supplied. Requested component IDs are checked in the creation transaction against
the next available number, including deleted IDs. Slugs and category sibling ranks can be supplied
on creation. The application assigns revision timestamps locally.

### Profile and library selection

The desktop and CLI resolve `~/.config/diycat/settings.toml` through the same profile helper. The
comparison build uses the same filename inside its own directory. Store the selected location and
inactive path/UUID pairs separately. A verified relocation retains the source. Copies may share an
identifier. Recheck both the path and identifier when selecting a remembered library.

The CLI resolves a catalog for every operation. An absolute `--library` folder overrides a pinned
`cli_default` location, followed by the desktop selection. Known paths require the stored UUID. An
unlisted explicit folder opens without registration. Failure stops selection. Relocation updates a
matching pin in the same profile write. Both clients check a pinned path before initializing a new
library. Switching and restoring leave it unchanged.

Desktop and CLI preference updates merge changed keys under the same settings lock. A CLI preview
binds the patch to the prior settings. Recheck the token under the settings lock before saving.
Library changes include the selected and remembered folders in their preview. Document operations
use owner revisions and the shared attachment validator. Deletion previews account for stock effects
and check the current dependency graph.

### Agent record previews

Run `cargo test --locked --test agent` from `src-tauri`. The tests launch the CLI with a fresh
temporary home, settings and library. They exercise the actual JSON commands across processes.

A record preview opens the selected library read-only and simulates the ledger operation on a
temporary SQLite snapshot. The token covers the canonical folder, library UUID, input, deletion
generation and revisions. Confirmation checks the token and receipt expectation in the same
transaction as the insert or update. Patches check the record kind and revision, preserve omitted
fields and replace supplied lines. Balance comparisons include both old and new component IDs.
Record patches reject direct file edits and protected keys. Each save commits independently.

The `records configure` command shares this protocol. It merges category rules by field and
attribute and delegates moves to the desktop tree operation. A linked list rename runs alone. The
preview compares revisions to identify rewritten components and other records. Effective inherited
rules may change without a component revision. Purchase list changes compare receipt flags per
order, including empty orders, before commit. A net balance alone could mask two opposite movements.

Gallery operations use the same review protocol. Adding a photo binds the source bytes to the token.
Previews read the existing media and calculate the new WebP key in memory. Confirmation uses the
shared staging and rollback mechanism. Each crop follows its photo through moves. Export verifies
the selected revision and key, then writes a new WebP outside the library without overwriting an
existing file. Export leaves the library unchanged.

## Library snapshots

The core uses `VACUUM INTO` to take a consistent snapshot. It extracts the archive into a temporary
directory and checks file digests, SQLite integrity and foreign keys before publishing the ZIP.
DIYCat also checks document links, project history and stock movements. It verifies each distinct
WebP referenced by cards, their history or projects once, including files missing from the ZIP.
Verification precedes retention. A new destination resets tracking. Each schedule, retention policy
and ZIP filename uses the library UUID and a 96-bit tag derived from the canonical folder path.
Restored and relocated copies start independent histories.

The writer lock lives at `~/.config/diycat/engine/writer.lock`. The `backup` section of the TOML
file tracks created archives. Selecting another destination starts a new list. Google Drive handles
cloud synchronization when the destination is a synced folder.

## Catalog data and operations

### Category hierarchy

The `parent` field stores the local ID of the parent category. A category without a parent sits at
the top level. The core validates the parent chain inside a SQLite transaction. The editor and CLI
combine fields from root to leaf, keeping the first occurrence of each name. Backups preserve these
relationships in the database.

The core checks category names per parent on save and move. It checks local field names per
category. Both checks ignore case. The first category keeps its original text key. On a collision
the core assigns a separate `categoryKey` using the entry ID and checks for existing keys and cards.
Moving a branch preserves its keys. Renaming a category updates linked cards and their revisions in
the same transaction. CSV uses slugs to resolve local keys.

### Interrupted photo imports

For a local-only import of a new WebP image, the core creates a temporary file in the library root
and a hard link in `images/`. After committing the card, it removes the temporary link. On reopening
the library, it processes remaining links inside a write transaction.

If a card or its history references the image, the file stays in `images/`. Otherwise, the core
removes the image only after confirming that both links point to the same file. It leaves unrelated
photos alone. Remote writes use separate staging so that reopening the library cannot discard an
image while the server outcome is unknown.

### Category specifications

Category documents store field order in `fields` and definitions in `rules`. Missing definitions
resolve to optional short text. Cards store string values and a separate `units` map. Both maps use
field names as keys. Existing documents require no rewrite.

The Rust core resolves ancestors from the root and takes the first definition of each name. It
applies defaults to absent keys and validates the result in previews and saves. Category edits
recheck stored values in affected categories inside the same SQLite transaction. A conflict rolls
back the edit without rewriting cards or their history. New inherited fields with initial values
write the value and unit to existing descendant cards with a new revision. Changing a default later
leaves those values intact.

### Reference lists and project images

Each reference list is a revision-checked entry of kind `reference`. Its permanent name selects the
destination control. Its ordered `fields` array contains suggestions. The core checks list identity
and case-insensitive uniqueness inside the write transaction. Records store selected strings
independently of the suggestion list.

An explicit linked rename submits a single pair in `fieldRenames`. The transaction reads the saved
reference again and checks its revision. It replaces exact matches and updates status labels,
colors, defaults and receipt flags. A collision rolls back all changes. Order store and line seller
remain separate. Card changes retain revision history.

Project entries use an ordered `photos` array of WebP filenames. The first image is the cover. The
component and project editors share a gallery. Both use the same content-addressed image store.
Recovery checks project references before removing an interrupted import. A project without photos
has an empty gallery. Backups include the SQLite entries and the images directory.

### CSV exchange

The desktop reads a selected UTF-8 file into memory. The Rust core parses comma-delimited records,
recognizes the two legacy product help rows and validates the batch inside an immediate SQLite
transaction. Preview rolls the transaction back. Confirmation repeats validation and commits only
when the SHA-256 digest of the scope, source, library UUID and record revisions matches the preview.
New component revisions use the same history and validation paths as editor changes. Card scope
selects exactly one matching slug before checking row values. The digest covers the whole input. A
separate single-card replacement scope clears omitted active specifications, units and signs. A
token for a partial update cannot authorize replacement. The preview shows changed values by field.
A bulk move requires a shared defining ancestor for stored fields, units and signs. Multiple
selections use semicolons for simple values and JSON for ambiguous values.

Imported records retain their slug. When a stored slug is empty, CSV export derives a stable key
from the library UUID and row ID. A duplicate component starts with an empty slug. Category
activation is preserved as metadata for CSV exchange. The desktop exports parent categories first
and writes new files via a temporary file in the selected directory without replacing existing
files.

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

## Note order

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

## Category tree

Drag and drop and the keyboard-accessible move dialog share the same `move_category` command. Both
send the source ID, the destination parent (null for the root), the complete destination sibling
order and the revisions of all categories. Pagination only affects the view.

An immediate SQLite transaction checks the revision map, parent chain and sibling membership. It
writes one-based `categoryOrder` values and advances revisions only for changed rows. Descendants
retain their parent IDs. A change of parent also triggers validation of existing component
specifications against the new inheritance chain. A conflict rolls back the whole move.

## Desktop equivalents of web workflows

- The desktop has no accounts. Settings files containing retired identity fields are rejected.
- SQLite stores the catalog and its reference lists. The library folder holds photos. Media checks
  include historical references before offering cleanup of unused files.
- ZIP snapshots include local data and files. Google Drive can sync the backup folder. Keep the
  working database outside that folder.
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
