# Transferring a Django catalog

Use this comparison when mapping records from the archived Django application to DIYCat. The
workflow identifiers group the checks used for reconciliation. See the [user guide](usage.md) for
desktop operations and the [workflow audit](catalog-audit.md) for test limits.

## Desktop workflows

| Area | Current behavior |
| --- | --- |
| L01 | Explicit linked renames preview matching records. Ordinary list edits leave past records intact. |
| L02–03 | Shared ancestor fields survive moves. New defaults persist on existing descendant cards. Generated slugs support Cyrillic. |
| L04 | Card import matches one slug in a larger file. Bulk CSV supports category renames and compatible moves. |
| L05 | Collapse and expand all, remember folds per library and count direct and nested components. |
| L06 | Pick by branch and replace in place. Orders allow repeated components. |
| L07–08 | Inspect and sort an order, open component details and copy links and tracking numbers. |
| L09–10 | Save and continue, exchange CSV from the editor and export in tree or name order with readable choices. |
| L11 | Hover or focus previews use the open inspector. Component and project details support explicit enlargement. |
| L12–14 | Validate links, dates and decimal input. Show formatted values, status colors, zero counts and unused filter options. |
| L15–16 | Undo the last removed line, confirm photo removal and discard a new note. Use editor, CSV and language shortcuts. |

Custom organizers map named rectangular layouts to existing storage codes. The offline
[rehearsal](implementation.md#verify-migration-calculations) reconciles generated fixtures,
including ZIP recovery. D2–D4 are settled. Ambiguous article matches still require individual
review.

## Decisions that affect stored records

### D1 · Identity collisions

DIYCat allows matching names under different parents. Root categories share one namespace. Local
field names must be distinct within each category. Comparisons ignore case. Repeated inherited field
names keep the highest ancestor's rule. Test separate paths, moves, renames and CSV round trips.
Shared article numbers require a warning and explicit confirmation. Preserve separate IDs and
balances.

### D2 · Historical stock

Posted expenses remain editable, including the project and component lines. Saving replaces the
previous stock movement. Verify that insufficient stock rolls back the entire edit.

Preserve the original receipt flag for each order. Supply it independently as `expectReceipt`. Stop
if it differs from the desktop stock effect. DIYCat always posts `received` and configured receipt
stages. Use a distinct custom code if an old status shared the reserved code but had a different
effect. Verify the mapping before posting any order.

### D3 · Replacement versus partial updates

Django single-card import cleared applicable specifications absent from the row. Desktop import can
retain omitted fields. Field removal and branch changes can also leave local values. The old form
had fewer protections against data loss.

Keep omitted columns by default. The single-card replacement option requires a fresh preview and its
own confirmation. It resets omitted specifications in the current schema. The preview shows changes
to values, units and signs. Invalid required values block confirmation.

### D4 · Historical references and identifiers

Django cleared foreign links when a store or carrier was removed. Desktop documents retain text.
Django also had an administrative `renumber_ids` command. Desktop IDs appear in history, CLI
requests, CSV keys and legacy receipt tracking.

Keep historical text and stable IDs. Include available store and carrier names from past orders in
filters even after removal from suggestions. Never reconstruct unknown names or renumber IDs.

## Desktop replacements

| Legacy behavior | Desktop equivalent or boundary |
| --- | --- |
| Django authentication, separate users, private notes and administrator pages | One active library without accounts. User-specific records need a migration scope. |
| Docker, web hosting, sessions and SQL administration | Tauri and Rust use local SQLite. Optional libSQL synchronization transfers catalog records. |
| Cloudinary uploads and remote clearing | Optional Cloudinary storage for photos. ZIP backups include local files. A synced backup folder does not synchronize the live database. |
| Bulk clearing of local media while keeping broken references | Reviewed cleanup of unreferenced files with history protection. |
| Pineapple, Watermelon and Classic presets | Mantine appearance panel with light and dark modes, accent colors and compact navigation. |
| Note tabs, separate forms for editing fields, immediate gallery edits and modal line submissions | Batch notes, inline definitions and draft-based editors with explicit saving. L15 covers individual draft removal. |
| Whole UAH amounts, foreign prices with a decimal comma and fixed page choices | Fractional costs, stored conversion rates and additional page sizes. L12 covers input compatibility. |
| Component copy saved before editing | A draft copy without photos or stock can be cancelled before insertion. |

## Migration boundary

The one-time transfer uses the DIYCat skill and ordinary CLI operations. No dedicated Django
importer or MCP server is planned. The CLI can create categories, reference lists, projects, orders,
expenses and notes one at a time. It reads balances, edits cards, projects and orders, and handles
component and project photos. An empty comparison profile can be initialized from local preferences.
New cards can preserve gaps in ascending IDs. The CLI configures existing reference lists and
category rules. It previews linked edits and can move categories or reorder siblings. It manages
documents, edits expenses and notes, orders notes, previews deletions, switches libraries and
updates interface and backup preferences. The legacy receipt command expects prepared JSON with
local component IDs. It does not extract the Django database or reconstruct the full catalog. The
old category CSV contains no field definitions. Product CSV alone cannot restore relations, history,
stock movements or photos and documents.

Use a separate staging library. Keep a private source-to-destination map outside the project.
Preserve original timestamps there when the destination maintains its own revision times. Reconcile
the staging library before authorizing a switch.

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
| Media | Resolve local originals and separately supplied exports, cover order, project photos. Report missing and damaged files. |
| Recovery | A second run must not duplicate entries. Verify rollback, backup restore, missing links and totals before connecting a new library. |

See the [CLI guide](cli.md) for available commands.
