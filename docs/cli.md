# Using the CLI with an agent

Open a library in DIYCat first. You can then close the app. The bundled command-line interface (CLI)
uses the same library.

## Connect the skill

Attach the entire [DIYCat skill folder](../skills/diycat/) to your agent. Keep `SKILL.md`,
`agents/`, `references/` and `scripts/` together. For a local Codex installation, you can link the
folder from the repository root if the destination is unused.

```sh
mkdir -p "$HOME/.codex/skills"
ln -s "$PWD/skills/diycat" "$HOME/.codex/skills/diycat"
```

Open a new chat and try this read-only request.

> $diycat Manual mode. Check the CLI version and show up to ten categories. Save nothing.

An empty category list means the connected library has no categories. Add the first one in DIYCat.
The skill uses the installed app and needs no MCP server. The optional jq filter summarizes previews
locally. Only the relevant workflow guide needs to enter the conversation.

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
example assumes you have a category named `Sensors`. Use the exact key from `categories`. After
0.4.0 a key may include a suffix such as `Sensors [#17]` to distinguish branches. Keep the suffix.
Refresh the keys after renaming a category.

```sh
app=/Applications/DIYCat.app/Contents/MacOS/diycat
"$app" --help
"$app" categories
"$app" search BME280
echo '{"name":"BME280","category":"Sensors"}' | "$app" create --dry-run
```

Review the preview. To save, repeat the command without `--dry-run`. You can pass `--file card.json`
instead of piping JSON into `create` or `update`.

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
retains photos during edits. Add new photos in the app.

Return to the catalog window to refresh it. If an editor is open, DIYCat keeps your draft. If the
revision has changed, review the latest card before trying to save again.

## Specification rules (after 0.2.0)

Run `"$app" schema` to inspect the effective rules for each category. Use strings in `values`. Send
a number as `"5"`, a range as `"2 ... 8"` or `"2"`, a pair as `"12x5"` and a boolean as `"true"` or
`"false"`. Use an exact option when `restrictChoices` is enabled. Encode multiple choices as a JSON
array inside a string.

```json
{"values":{"Voltage":"5","Modes":"[\"A\",\"B\"]"},"units":{"Voltage":"V"}}
```

Use field names and units from your library. Supplying `units` replaces the whole map. Inspect
`after` in a dry run to check defaults and selected units before saving.

## Field conditions (after 0.3.0)

Check the inherited schema before editing. For numeric fields with `allowSignBefore` or
`allowSignAfter`, send signs separately. Each supplied map replaces the corresponding map.

```json
{"values":{"Voltage":"5"},"signBefore":{"Voltage":"≤"},"units":{"Voltage":"V"}}
```

Respect `allowSingleValue` and `orderedRange` for ranges and `requireBothValues` for pairs. The
display flags `showSigns` and `showNoWhenEmpty` do not change the stored values.

## Preview old Purchase records (after 0.4.0)

Use `legacy-purchases` only for the original standalone Django Purchase model. Map each product to
its desktop component ID first. Exclude order lines, expenses and calculated stock totals. Provide a
JSON array of up to 5,000 rows. Each price is the unit price in UAH kopecks.

```json
[{"sourceId":7,"component":12,"purchasedAt":"2024-02-29","quantity":3,"priceMinor":125,"storeUrl":""}]
```

Run `diycat legacy-purchases --file receipts.json` to preview balances without posting receipts.
Check the source IDs, local component IDs, prices and balances. Back up the library before applying.
Only after review, repeat the same command with `--confirm TOKEN` using the preview token. Changes
to the input or library invalidate the preview. Each row creates one received order. The library
remembers source IDs even after order deletion and rejects duplicate batches.
