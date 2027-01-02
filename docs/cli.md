# Using the CLI with an agent

Check the bundled executable and verify the library before each task. The command-line interface
(CLI) can use a different library from the desktop.

Set the executable path in your shell. Adjust it if you keep the app in a different folder. Replace
the example file paths, folder variables and record IDs before using a command.

```sh
app=/Applications/DIYCat.app/Contents/MacOS/diycat
"$app" --help
```

## Choose the agent library

Use **Settings → Library → CLI library** to pin a registered folder. Choose
**Follow the open library** to use the desktop selection. One explicit folder takes priority for one
catalog command. Supply an existing absolute directory. Unlisted folders work too.

```sh
"$app" libraries current
"$app" --library "$another_folder" libraries current
"$app" --library "$another_folder" stock list
```

Use the same folder for lookups, preview, confirmation and verification. Stop if the path or UUID
changes. A missing target stops the operation. A one-off selection leaves both saved choices intact.
Use `libraries list` to compare the desktop (`active`), pinned (`default`) and resolved
(`effective`) locations. The listing does not open the databases.

## Libraries and settings

Close the desktop before changing its active library or preferences through the CLI.

```sh
"$app" libraries list
"$app" libraries set-default --directory "$saved_folder"
"$app" libraries clear-default
"$app" libraries create --directory "$empty_folder"
"$app" libraries open --directory "$existing_folder"
"$app" libraries switch --directory "$saved_folder"
"$app" libraries relocate --directory "$destination_parent"
"$app" libraries forget --directory "$inactive_folder"
"$app" settings get
printf '%s\n' '{"interface":{"dark":true}}' | "$app" settings update
```

Each change above is a separate preview. Review one plan, then repeat the same command and input
with `--confirm "$token"`. Relocation keeps the original. If you move a pinned library outside
DIYCat, change the CLI default before creating a library at the old path. Check the path as well as
the UUID in `libraries list`, then resolve record IDs in the selected library. Forget removes a
shortcut only. Use `settings get` to review preferences. Patch only the fields you need. See
[settings and backup fields](../skills/diycat/references/settings.md).

## Notes, expenses, deletion and documents

Use `records update ID` with a kind, revision and partial patch. An expense line array replaces all
positions. Review every changed balance. Use `records order-notes` with the complete ordered array
of ID and revision pairs. Preview `records remove KIND ID --revision R` for a component, category,
project, purchase, expense or note. Check the record name, links, history and stock before
confirming. See [examples](../skills/diycat/references/management.md).

Use `documents list OWNER ID` on a component or project. Add or detach with the current owner
revision and preview token. Export immediately to an unused file outside the library. Positions
start at one. See [document commands](../skills/diycat/references/documents.md).

## Start an empty test library

Only use this for a requested new profile. Use the test executable for the entire transfer. A build
compiled with `DIYCAT_COMPARISON=1` has its own settings under
`~/.config/diycat/engine/comparison/`. Running a regular build with that variable does not switch
profiles.

```sh
"$app" init --help
"$app" init --directory "$empty_folder" --profile "$preferences_file"
"$app" stock list
```

Use an existing empty folder and an absolute path. Omit `--profile` for defaults. Otherwise pass a
local JSON object such as `{"lang":"ru","dark":false,"grid":false,"currency":"UAH"}`. Keep personal
preferences private. The command returns the library UUID. It refuses to replace existing settings.

For a one-time transfer, create cards in ascending source order. The optional integer `newId` must
exceed all previously issued component IDs and be at most 2147483647. Skipped IDs stay unavailable.
Verify the ID in the dry run and read back each saved card. Never pass `stock`. Preserve existing
slugs on cards, projects and categories with `slug`. New categories accept `categoryOrder` for
sibling order. Create parents first and map record IDs by source type. Check the receipt flag and
per-component changes before confirming each order.

## Verify the library

The CLI and desktop app require the current library format. A dry run checks the stored revision,
photo references and conflicts before reporting the result. A later write checks again. If another
client has changed the card, read it again and repeat the preview.

## Connect the skill

Attach the entire [DIYCat skill folder](../skills/diycat/) to your agent. Keep `SKILL.md`,
`agents/`, `references/` and `scripts/` together. For a local Codex installation, you can link the
folder from the repository root if the destination is unused.

```sh
mkdir -p "$HOME/.codex/skills"
ln -s "$PWD/skills/diycat" "$HOME/.codex/skills/diycat"
```

Open a new chat and try this read-only request.

> $diycat Manual mode. Verify the selected library and show up to ten categories. Save nothing.

An empty category list means the connected library has no categories. Add the first one in DIYCat or
use `records create` if listed by `--help`. The skill uses the installed app and needs no MCP
server. The optional jq filter summarizes previews locally. Only the relevant workflow guide needs
to enter the conversation.

Keep the skill and its preview filter together. Check `--help` on the executable you use. The
[read guide](../skills/diycat/references/reports.md) covers stock and projects. The
[record guide](../skills/diycat/references/records.md) explains how to preview, confirm and verify a
single record. Use the [edit guide](../skills/diycat/references/edits.md) to receive an existing
order. The [photo guide](../skills/diycat/references/photos.md) covers component and project
galleries.

## Choose a mode

Choose a mode at the start of each chat. You can change it during the conversation.

- **Manual** shows the proposed changes and waits for your approval before each write.
- **Semi-automatic** applies straightforward edits and asks about ambiguous or bulk changes.
- **Automatic** completes the requested edits within the agreed scope and reports the results.

```text
Request → Duplicate search → Preview → Save → Verify
```

## Preview a new component

Set `app` to the executable in your installed copy of DIYCat. Catalog commands return JSON. The
example assumes you have a category named `Sensors`. Use the exact key from `categories`. A key may
include a suffix such as `Sensors [#17]` to distinguish branches. Keep the suffix. Refresh the keys
after renaming a category.

```sh
"$app" --help
"$app" categories
"$app" search BME280
echo '{"name":"BME280","category":"Sensors"}' | "$app" create --dry-run
```

Review the preview. To save, repeat the command without `--dry-run`. You can pass `--file card.json`
instead of piping JSON into `create` or `update`. A saved card returns `id` and `revision` at the
top level. A saved record returns these fields inside `after`.

### Confirm a shared article

When a create, update or restore would reuse another card’s article number, the dry run includes
`articleMatches` and a `token`. Review the matching IDs and names with the user. After explicit
approval, repeat the same command and input with `--confirm-article TOKEN` instead of `--dry-run`. A
changed draft or matching card requires a fresh preview. Keep the token local. Confirmation leaves
the other cards and their stock intact.

## Inspect projects and stock

These read-only commands return JSON. Replace sample identifiers with local IDs from `projects list`
or `search`. A project ID and a component ID refer to different records.

```sh
"$app" projects list
"$app" projects get 12
"$app" projects components 12
"$app" stock list
"$app" stock list --location A-03 --below 5
"$app" stock list --component 42
```

- `projects list` includes active and inactive projects, their IDs, statuses and position counts.
  `projects get` includes the full record with file metadata.
- `projects components` reads the plan and current balances from one snapshot. For each position,
  `shortage` equals `max(required - stock, 0)`. Planning does not reserve stock. Posted expenses
  already affect stock. This comparison treats the plan as a full build.
- `stock list` includes zero balances. Filters combine. Locations match exactly and `--below` is
  exclusive. No matches return an empty array. Unknown project IDs return an error.

## Create one catalog record

Use `"$app" records create --help` for input fields by record kind and a category example. Use
`records list KIND` to look for a match. Use `records get ID` to inspect an existing record. Record
IDs and component IDs belong to separate lists.

```text
Check existing records → Preview JSON → Review balances → Confirm → Read back
```

```sh
"$app" records list category
draft='{"kind":"category","name":"Sensors","fields":["Power"],"rules":{"Power":{"kind":"number","units":["W"]}}}'
printf '%s\n' "$draft" | "$app" records create
```

Check `after`, `receipt` and `balances`. Keep the token local. Only after reviewing the preview,
repeat the same input with the returned token. Replace `TOKEN` and `ID` with the token and saved ID.

```sh
printf '%s\n' "$draft" | "$app" records create --confirm TOKEN
"$app" records get ID
"$app" categories
```

Both calls also accept `--file record.json` instead of stdin. A change to the input, selected
library, folder or catalog revisions requires a new preview. Never retry an uncertain write until
you have checked the saved records. Each confirmation saves one record independently.

| Kind | Fields besides `kind` and `name` |
| --- | --- |
| `category` | Parent record ID in `parent`, ordered `fields`, `rules` and `inactive`. |
| `reference` | A new named list with `fields`, `labels`, `colors`, `defaultValue`, `receipts` or `organizers` where applicable. Edit existing lists with `records configure`. |
| `note` | Body in `notes` and optional `date` (YYYY-MM-DD). |
| `project` | `status`, `group`, `inactive`, `notes` and planned `lines` with `component` and `quantity`. |
| `purchase` | `date`, `status`, `expectReceipt`, store in `group`, `number`, `notes` and priced `lines`. |
| `expense` | Project ID in `project`, `date`, `notes` and consumed `lines` with `component` and `quantity`. |

Example order for component 12 at 10.50 UAH per unit. Use local IDs and ISO dates.

```json
{
  "kind": "purchase", "name": "Bench supplies", "date": "2026-01-04",
  "status": "received", "expectReceipt": true,
  "lines": [{"component": 12, "quantity": 7, "amount": 1050, "currency": "UAH", "rate": 10000}]
}
```

Use integer minor units for `amount` and optional actual UAH unit cost `paid`. The exchange rate
uses ten-thousandths. A missing historical rate requires the actual cost. The optional line fields
are `seller`, `sellerUrl`, `url`, `delivery`, `tracking` and `lineId`.

Set `expectReceipt` from the independent record of delivery. A mismatch stops the operation. The
built-in `received` status always adds stock. A new `purchases` reference list can mark additional
codes in `receipts`. The CLI rejects a list that would post an existing pending order. Check
`stock list --component ID` after confirming. Projects only describe requirements.

## Edit categories and reference lists

Use `records list category` to resolve the parent, sibling rank and exact category key. Read
`records get ID` for local definitions. Read `schema` for inherited rules. Use the defining category
ID to change a rule. Use `update` on the component ID to change a measured value.

```sh
"$app" records configure --help
"$app" records get "$id" | jq '{kind,name,revision,fields}'
patch='{"kind":"category","revision":3,"rules":{"Voltage":{"max":"24"}}}'
preview=$(printf '%s\n' "$patch" | "$app" records configure "$id") || exit 1
printf '%s\n' "$preview" | jq '{before,after,impact}'
```

Replace the sample revision and field. This patch preserves the previous minimum, units and other
rules. A supplied `fields` array sets the entire local order. Keep all existing local fields. Rename
with `fieldRenames` to move linked values, units and signs. Moves take a separate patch with
`parent` and all destination `siblings` in order. Use null for the root.

Check `impact.components` and `impact.records` for other rows rewritten by the edit. A changed rule
can affect descendants without rewriting a card. Reference lists replace supplied arrays and maps. A
linked rename must be the only change. Use the full `labels` map to rename the project statuses
`planned` and `in_progress`. Overview requires both codes. Changes to an existing order's receipt
flag are blocked. See the [configuration guide](../skills/diycat/references/configure.md) for
examples.

After reviewing the preview, confirm with the same ID and JSON. Read the saved revision and check
the affected records. A concurrent edit invalidates the token.

```sh
token=$(printf '%s\n' "$preview" | jq -er 'select(.dryRun==true)|.token|strings|select(length>0)') || exit 1
printf '%s\n' "$patch" | "$app" records configure "$id" --confirm "$token"
"$app" records get "$id"
```

## Edit an existing order or project

Check `"$app" records --help` for `update`. Identify the target with `records list purchase` or
`records list project`. Check the record with `records get ID` and supply its kind and revision. Use
the following examples independently. Replace the example IDs and revisions with current ones.

```sh
"$app" records get 3
echo '{"kind":"purchase","revision":1,"status":"received","expectReceipt":true}' | "$app" records update 3
"$app" records get 2
echo '{"kind":"project","revision":1,"lines":[{"component":1,"quantity":6}]}' | "$app" records update 2
```

These commands preview changes. Check `before`, `after`, `receipt` and `balances`. Keep the token
local. For a purchase, supply `expectReceipt` for the resulting status even when only changing
notes. A new status replaces the existing movement. Never receive an order by creating another one.

Omitted fields remain unchanged. Supplying `lines` replaces all positions. An empty array removes
every position. Preserve all retained order lines and their prices and delivery details. On a
project, use only `component` and `quantity` per line. Changing a plan leaves balances unchanged.

After approval, repeat the identical input with `records update ID --confirm TOKEN`. Both steps
accept `--file patch.json`. Verify the new revision, then read `stock list --component ID` or
`projects components ID`. Review again after a conflict or change to the library.

## Manage photos

Use `component` or `project` and the corresponding ID. Gallery positions start at 1. The first photo
is the cover. Each example below is independent. Replace the revision with the current value from
`photos list` before each change.

```sh
"$app" photos list project 2
"$app" photos add project 2 --file "bench.png" --revision 1
"$app" photos move project 2 2 1 --revision 3
"$app" photos crop project 2 1 --left 10 --top 5 --right 90 --bottom 95 --revision 4
"$app" photos reset project 2 1 --revision 5
"$app" photos remove project 2 2 --revision 6
```

Changes require a preview. Compare `before` and `after`. Repeat the same command with
`--confirm TOKEN` to save and run `photos list` again. A changed input file invalidates the token.
Use a regular PNG, JPEG or WebP up to 36 MiB. The library stores an oriented WebP up to 2,000 pixels
on the long edge. Crops use whole percentages measured from the top left. The minimum width and
height are 5%. A crop follows its photo when moved. Removal detaches a link. It leaves shared files
and card history intact.

Export writes a new WebP outside the library immediately. It refuses existing files. The default
applies the crop. Add `--uncropped` for the stored image. The input file remains untouched.

```sh
"$app" photos export component 1 1 --revision 2 --output "view.webp"
```

## Edit a card and restore a revision

Use the ID from `search` or `create` and the current revision from `get`. This example previews a
change to card 1 at revision 1.

```sh
"$app" get 1
echo '{"revision":1,"maker":"Bosch"}' | "$app" update 1 --dry-run
```

After saving the update, check the current revision again. If the card is now at revision 2, preview
restoring revision 1.

```sh
"$app" history 1
"$app" get 1
"$app" restore 1 1 --revision 2 --dry-run
```

Saving a restore creates a new revision. Stock still reflects receipts and expenses. An update that
includes `values` replaces the entire object. Preserve any existing fields you want to keep. The CLI
retains photos, crop bounds and documents during edits. Use `photos` for gallery changes. Use
`documents` to manage attachments. A revision restore reapplies the earlier links and crop bounds.
Preview checks the referenced files.

Return to the catalog window to refresh it. If an editor is open, DIYCat keeps your draft. If the
revision has changed, review the latest card before trying to save again.

## Specification rules

Run `"$app" schema` to inspect the effective rules for each category. Use strings in `values`. Send
a number as `"5"`, a range as `"2 ... 8"` or `"2"`, a pair as `"12x5"` and a boolean as `"true"` or
`"false"`. Use an exact option when `restrictChoices` is enabled. Encode multiple choices as a JSON
array inside a string.

```json
{"values":{"Voltage":"5","Modes":"[\"A\",\"B\"]"},"units":{"Voltage":"V"}}
```

Use field names and units from your library. Supplying `units` replaces the whole map. Inspect
`after` in a dry run to check defaults and selected units before saving.

## Field conditions

Check the inherited schema before editing. For numeric fields with `allowSignBefore` or
`allowSignAfter`, send signs separately. Each supplied map replaces the corresponding map.

```json
{"values":{"Voltage":"5"},"signBefore":{"Voltage":"≤"},"units":{"Voltage":"V"}}
```

Respect `allowSingleValue` and `orderedRange` for ranges and `requireBothValues` for pairs. The
display flags `showSigns` and `showNoWhenEmpty` do not change the stored values.

## Preview old Purchase records

Use `legacy-purchases` only for the original standalone Django Purchase model. Map each product to
its desktop component ID first. Exclude order lines, expenses and calculated stock totals. Provide a
JSON array of up to 5,000 rows. Each price is the unit price in UAH kopecks.

```json
[{"sourceId":7,"component":12,"purchasedAt":"2024-02-29","quantity":3,"priceMinor":125,"storeUrl":""}]
```

Run `diycat legacy-purchases --file receipts.json` to preview balances without posting receipts.
Check the source IDs, local component IDs, prices and balances. Back up the library before applying.
Only after review, repeat the same command with `--confirm TOKEN` using the preview token. Changes
to the input or library invalidate the preview. CSV and receipt previews also use the resolved
library path. Preview again after moving or restoring a library. Each row creates one received
order. The library remembers source IDs even after order deletion and rejects duplicate batches.
