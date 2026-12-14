# Legacy workflow comparison

Baseline: desktop commit `8cde5ab`, four local commits after 0.4.0. This comparison covers the
archived Django application and the desktop source. It does not describe the currently installed
Homebrew build. The [workflow audit](catalog-audit.md) reports tests of the implemented subset.

## Reading the comparison

The 16 identifiers below describe differences in behavior. Each can cover several related actions.
The first four affect existing data or interchange. The next eight cover frequent workflows. The
last four cover presentation and shortcuts. The proposed checks describe acceptable outcomes. They
do not authorize overwriting data or changing a policy.

Beads tracks progress under `DIYCat-uvb`. Each child number matches its L number. Use
`bd show DIYCat-uvb` for current progress and `bd show DIYCat-uvb.1` for L01, for example. Use these
identifiers in tests and commits. Update the corresponding comparison when behavior changes. Record
verification and remaining work in Beads.

The comparison used the archive's URL declarations, views, forms, models, signals, templates,
management commands and test cases. Archive names below refer to `old/catalog`,
`old/templates/catalog` and `old/tests/test_models.py` in the local reference copy. The archive
stays outside the public repository. Current TypeScript names refer to `src/`. The SQLite
implementation lives in `src-tauri/crates/catalog/src/`. This is a source review. No production
database, personal photos or live Django instance were needed.

## Coverage index

| Area | Existing desktop coverage | Differences |
| --- | --- | --- |
| Overview | Active projects, pending orders, recent orders and section counts | L14 |
| Components | Search, filters, copy, edit, details, stock, photo ordering and protected deletion | L02–03, L09, L11–16 |
| Categories | Search, activity, parent changes, manual order and inherited specifications | L02–05, L10, D1 |
| Projects | Search, group filters, composition, photos and quick editing | L01, L03, L06, L11, L13–16 |
| Orders and positions | Stages, prices, currencies, tracking, copies, receipt movements and filters | L01, L06–08, L12–15, D2 |
| Expenses | Project snapshot, filters, balance checks and reversal | D2 |
| Notes | Multiple drafts, atomic saving, manual order and deletion | L15 |
| Settings and lists | Local profile, languages, themes, rates, ordered values, status labels and defaults | L01, L12, L16, D4 |
| CSV | Preview, stale checks, confirmation and import or export by scope | L03–04, L09–10, L16, D3 |
| Files and maintenance | Local WebP, integrity checks, orphan review, ZIP backup and restore | Desktop replacements below |

## Data and interchange

### L01 · Linked reference renames

Django propagated changes to project groups, linked stores, carriers and status codes. Desktop
references are mostly text suggestions. A display label can change independently, but replacing a
code can strand old records.

**Verification.** Rename each linked value with a preview. Check existing cards, project and order
filters, default status, colors and receipt flags. Reject conflicts atomically. A rename alone must
never change stock.

**Evidence.** Django `project_settings`, `normalize_project_statuses`, `Store`, `DeliveryService`.
Desktop `References`, `Preferences`, `Stage`, `ledger.rs`.

### L02 · Category changes and field identity

Django retained common field definitions when moving a card. The editor resets values, units and
signs after confirmation. Django also populated existing descendants when a field was added. Desktop
defaults can remain virtual until save.

**Verification.** Move a card between sibling categories. Keep shared values, units and signs.
Preview fields that cease to apply. Check that changing a new default a second time cannot silently
rewrite existing values in the editor, CLI or CSV.

**Evidence.** Django `Product.sync_specifications`, `Category.inherited_specifications`,
`signals.py`. Desktop `Editor.changeCategory`, `specs.ts`, `specs.rs`.

### L03 · Cyrillic slugs and automatic generation

The legacy identifier generator transliterated names and resolved collisions. The desktop generator
drops Cyrillic letters and can return `item`. Saving a blank slug can leave it empty and CSV then
uses a library-specific key.

**Verification.** Use a shared generator for categories, components and projects. Check Russian and
Ukrainian names, punctuation, duplicates and regeneration. Preserve existing identifiers and the
ability to match earlier exports.

**Evidence.** Django `unique_slug`, `AutoSlugModel.save`, `slug_preview`. Desktop `SlugField`,
`lib.rs`, `exchange.rs`.

### L04 · CSV update scope and compatibility

Django could select one matching slug inside a full export, rename a category by slug and change a
component category during import. Desktop single-card mode requires exactly one row. Some bulk
changes require the editor.

**Verification.** Preview only the requested card from a multi-row file. Reject missing or ambiguous
matches. Show category renames, moves, affected fields and conflicts before applying. Check the
separate CSV policy decisions below.

**Evidence.** Django `category_import`, `product_import`, `product_card_import`. Desktop `Exchange`,
`exchange.rs`.

## Everyday workflows

### L05 · Category branch controls

Manual sorting and cross-level moves work. Individual collapse, collapse all, expand all and
remembered branch state are absent. The old count was direct membership. The desktop number includes
descendants.

**Verification.** Reopen the tree, search within a hidden branch, clear filters and move a branch
across pages. Keep collapse state local to the library. Distinguish direct and subtree counts.

**Evidence.** Django `category_list.html`, `category_list`. Desktop `CategoryRow`, `Workspace`,
`Journal`.

### L06 · Picking and replacing components

Project and purchase editors lack a category filter with descendants. An existing line cannot switch
to another component in place. The shared picker also excludes parts used in the order, though
copies are supported.

**Verification.** Narrow the list to a parent and search its descendants. Replace a line while
keeping quantity and order metadata. Enforce project uniqueness. Allow repeated order items without
losing seller, price or tracking.

**Evidence.** Django `ProjectComponentForm`, `project_component_edit`, `procurement_form.html`.
Desktop `Workspace.available`, `Position`.

### L07 · Order detail and line sorting

Opening an order starts editing. There is no separate read-only order with a sortable table of its
own positions. Sorting across all purchase items already works.

**Verification.** View an order without starting a draft. Sort by component, category, both prices,
quantity, seller and tracking. Keep links and an edit action. Sorting must not rewrite the order.

**Evidence.** Django `procurement_detail`, `procurement_form.html`. Desktop `Workspace`, `Details`.

### L08 · Purchase item shortcuts

The cross-order list opens the order editor. Direct component navigation and one-click tracking copy
from that list are missing. The editor opens product URLs and copies tracking numbers but lacks the
product URL copy action.

**Verification.** Open the component and the order independently. Copy the correct tracking number
or product link, including duplicate lines. Return to the same filters and page. Show unit UAH cost
separately from line totals.

**Evidence.** Django `procurement_item_list.html`, `procurement_form.html`. Desktop `PurchaseItems`,
`OrderLinks`.

### L09 · Component editor continuity

Saving closes the editor. Single-card CSV is available from Quick view. The old editor offered
import and export and returned to the same editor.

**Verification.** Offer save-and-continue and editor CSV actions. Preserve selection, active section
and search state. Handle unsaved edits explicitly and reload the confirmed revision.

**Evidence.** Django `ProductUpdateView`, `product_form.html`, `product_card_import`. Desktop
`Editor`, `main.persist`, `Exchange`.

### L10 · Readable CSV exports and tree order

Labels and option hints exist. Multiple selections still export as JSON. Categories are ordered by
depth rather than the manually ordered tree. The old product export was alphabetical.

**Verification.** Check a nested tree after reordering siblings and a component with several
selections. Verify readable values, escaping, units, Unicode, semicolons inside choices and lossless
reimport. Keep machine-readable input compatible.

**Evidence.** Django `_specification_csv_value`, `category_export`, `product_export`. Desktop
`exchange.rs`.

### L11 · List previews and original-size photos

The inspector follows selection. The old list also previewed images on hover and specifications on
hover or focus without changing selection. Detail photos linked to a larger image.

**Verification.** Preview another row without changing selection. Include additional specifications.
Open the largest stored image from component and project galleries. Support keyboard dismissal and
lazy loading.

**Evidence.** Django `product_list.html`, `product_specification_preview`, product and project
detail templates. Desktop `main`, `Details.Photos`.

### L12 · Input validation at save time

Seller and product URLs can be stored as plain text. Opening a link is guarded separately. The
profile saves an email on change without the old form validation. Some length and precision rules
differ.

**Verification.** Check invalid URLs, email, date and price boundaries with synthetic input. Report
errors at the field. Verify comma and period entry for decimals and preserve the desktop ability to
record fractional UAH costs.

**Evidence.** Django `ProcurementItemForm`, `UserSettingsForm`, Django model fields. Desktop
`Workspace.Position`, `LocalOptions`, `settings.rs`, `ledger.rs`.

## Presentation and shortcuts

### L13 · Detail formatting and status labels

Details can show raw status codes instead of configured or translated labels. Multiple-choice units
follow the value instead of the field name. Stored dimension strings can retain trailing zeroes.

**Verification.** Check activity and status colors in both details, custom status names, localized
built-ins, multiple-choice units and normalized dimensions. Preserve the original values.

**Evidence.** Django `ProductDetailView`, `_display_decimal`, product and project detail templates.
Desktop `Details`, `specs.displayValue`, `Stage`.

### L14 · Counts and filter choices

List counts omit configured statuses with zero results. Several selectors only include values
present in rows. The order list emphasizes totals instead of the old per-order position count.

**Verification.** Show configured statuses in order, including zero counts. Check unused stores,
categories and carriers. Count positions separately from quantities and money. Verify empty filters
and multiple pages.

**Evidence.** Django `product_list`, `project_list`, `procurement_list`, `procurement_item_list`.
Desktop `main.counts`, `journalRows`, `Journal`, `PurchaseItems`, `Workspace`.

### L15 · Operation feedback and row removal

Record deletion has safeguards. Success messages for saves, copies and removals are inconsistent.
Several line removals happen immediately in a draft. A new blank note in the batch form has no
individual discard action.

**Verification.** Provide translated feedback. Allow discarding a new note without losing other
edits. Confirm or undo individual removals where losing a draft would be costly. Preserve existing
record-level checks.

**Evidence.** Django Django messages, `base.html`, note, project and order forms. Desktop `main`,
`Workspace`, `Gallery`, `RemovalDialog`.

### L16 · Access to common actions

Global CSV exchange, Quick view, Appearance and Settings exist. The old lists exposed
section-specific CSV shortcuts. Detail views could go directly to editing. The header had language
and theme shortcuts.

**Verification.** Check direct entry into the appropriate CSV mode and editing from linked details.
Preserve unsaved changes. Keep the agreed separate Appearance panel and Settings page when
considering shortcuts.

**Evidence.** Django `base.html`, `category_list.html`, `product_list.html`, `product_detail.html`.
Desktop `main`, `Details`, `Exchange`, `Preferences`.

## Decisions that affect stored records

Beads item `DIYCat-uvb.17` groups these four decisions. The recommendations below remain proposals.

### D1 · Identity collisions

Django links categories and definitions by ID. Different branches may share a category name.
Ancestor and descendant fields can also share a name. DIYCat requires unique category names and the
highest ancestor wins. CSV and CLI may reject duplicate component names or articles.

Detect collisions before import. Keep separate source IDs and paths. Never merge records or silently
pick one value. Decide between stable ID-based links and a reviewed mapping.

### D2 · Historical stock

Django permitted configurable receipt flags on every purchase status. DIYCat always posts
`received`. Django froze the project and components after posting an expense. Desktop editing can
change them and recalculate balances.

Compare stock under both policies. Keep the current safeguards until a decision. A conservative
option is to correct posted lines through reversal and reposting.

### D3 · Replacement versus partial updates

Django single-card import cleared applicable specifications absent from the row. Desktop import can
retain omitted fields. Field removal and branch changes can also leave local values. The old form
had fewer protections against data loss.

Prefer a preview showing retained, cleared and incompatible values. Require an explicit choice for
destructive replacement. Do not change default import semantics silently.

### D4 · Historical references and identifiers

Django cleared foreign links when a store or carrier was removed. Desktop documents retain text.
Django also had an administrative `renumber_ids` command. Desktop IDs appear in history, CLI
requests, CSV keys and legacy receipt tracking.

Prefer retaining historical text and stable IDs. Decide how a retired suggestion should appear in
filters. Never renumber live records as part of ordinary parity work.

## Desktop replacements

| Legacy behavior | Desktop equivalent or boundary |
| --- | --- |
| Django authentication, separate users, private notes and administrator pages | One local profile and one active library. User-specific records need a migration scope. |
| Docker, web hosting, sessions, server assets, remote libSQL and SQL administration | Tauri, Rust, local SQLite and ZIP snapshots. Server deployment is outside desktop scope. |
| Cloudinary uploads, sync directions, job progress, connection checks and remote clearing | Local files, photo checks and optional backup to a Google Drive synced folder. Backup does not synchronize the live library. |
| Bulk clearing of local media while keeping broken references | Reviewed cleanup of unreferenced files with history protection. |
| Pineapple, Watermelon and Classic presets | Mantine appearance panel with light and dark modes, accent colors and compact navigation. |
| Note tabs, separate forms for editing fields, immediate gallery edits and modal line submissions | Batch notes, inline definitions and draft-based editors with explicit saving. L15 covers individual draft removal. |
| Whole UAH amounts, foreign prices with a decimal comma and fixed page choices | Fractional costs, stored conversion rates and additional page sizes. L12 covers input compatibility. |
| Component copy saved before editing | A draft copy without photos or stock can be cancelled before insertion. |

## Migration boundary

The CLI can read category rules, search and edit cards, restore a card revision and preview mapped
standalone `Purchase` rows. The legacy receipt command expects prepared JSON with local component
IDs. It does not extract the Django database or reconstruct the full catalog. The old category CSV
contains no field definitions. Product CSV alone cannot restore relations, history, stock movements
or photos.

The rehearsal in `DIYCat-uvb.18` uses only synthetic fixtures and a new temporary library. The
separate personal transfer in `DIYCat-u88` remains deferred until explicitly requested in a later
CLI session.

```text
Synthetic source → ID and status mapping → Staging library → Reconciliation report
```

| Reconciliation area | Evidence required before any real transfer |
| --- | --- |
| Identity | Source IDs, slugs, duplicate names and articles, category paths and manual ranks resolve without silent merges. |
| Definitions | Rules, defaults, options, units, signs, ordered reference lists, defaults and status effects survive the mapping. |
| Records | Components, projects, positions, notes and order, dates, groups, metadata and selected profile preferences reconcile. |
| Stock | Compare each component with standalone purchases plus received order quantities minus posted expense quantities. Exclude plans and pending orders. |
| Prices | Preserve actual UAH cost and original foreign amount and currency. Flag missing historical rates instead of inventing them. |
| Media | Resolve local originals and separately supplied exports, cover order, project photos and avatar. Report missing and damaged files. |
| Recovery | A second run must not duplicate entries. Verify rollback, backup restore, missing links and totals before connecting a new library. |

The existing [CLI guide](cli.md) documents available commands. Future agent batch operations and
general-purpose CLI expansion are separate from Django workflow parity.
