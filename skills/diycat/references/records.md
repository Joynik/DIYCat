# Create one record

Check `records --help` and `records create --help`. Search existing records of the same kind.
Inspect possible matches with `records get ID`. Stop on an ambiguous match. This command creates one
new record. For an existing order or project use the [edit workflow](edits.md). Use
[configure](configure.md) for existing categories and reference lists.

## Prepare the draft

Build one JSON object in `draft`. Use a JSON encoder for external text. Supply `kind` and `name`.
Omit IDs for the new record, revisions, slugs, timestamps, file fields and stock. Use verified local
IDs for links. See [transfer](transfer.md) for source slugs, ID mapping and initial category order.
The following examples are independent. Replace all sample IDs and values.

```json
{"kind":"category","name":"Sensors","fields":["Power"],"rules":{"Power":{"kind":"number","units":["W"]}}}
```

For a child category, add the parent's record ID in `parent`. List only local names in `fields` in
display order. Key each rule by its exact field name. After saving, use `records list category` to
resolve the saved ID to `categoryKey`. Read `schema` with that key to check inherited rules.

- Rule kinds are `string`, `text`, `number`, `range`, `pair`, `boolean`, `radio` and `checkbox`.
- Use strings for `initial`, `min` and `max`. Use arrays of strings for `units` and `options`.
  Preserve `required`, `restrictChoices`, `allowSingleValue`, `orderedRange` and `requireBothValues`
  where applicable. Keep values on the [component](cards.md), separate from field definitions.
- Reference lists use `defaultValue` for the default code. Key `labels` and `colors` by code. Only
  receipt codes belong in `receipts`.

```json
{"kind":"reference","name":"purchases","fields":["waiting","arrived"],"receipts":["arrived"]}
```

Create a missing reference list only when requested. Inspect existing lists first. Common names
include `stores`, `carriers`, `groups`, `makers`, `locations`, `units`, `projects` and `components`.
Preserve field order. For statuses, use the saved codes. The built-in `received` code always posts
stock and is reserved. A new list cannot reclassify pending orders.

```json
{"kind":"note","name":"Bench","date":"2026-01-05","notes":"Check probe calibration"}
```

```json
{"kind":"project","name":"Meter","lines":[{"component":12,"quantity":9}]}
```

Use optional `notes`, `group`, `status` and `inactive` on projects. Plans leave stock unchanged.
Project and expense lines require distinct components and positive integer quantities.

```json
{
  "kind":"purchase","name":"Bench supplies","date":"2026-01-04","group":"Lab shop",
  "number":"T-17","status":"received","expectReceipt":true,
  "lines":[{"component":12,"quantity":7,"amount":1050,"currency":"UAH","rate":10000}]
}
```

- Confirm the actual delivery state independently. Ordering alone implies no receipt. For a pending
  order use an appropriate pending code such as `ordered` and `expectReceipt:false`. For a delivery
  use the applicable receipt code and `expectReceipt:true`. During an authorized transfer preserve
  the source receipt flag. Stop on mismatch. Never flip the flag to pass a check.
- `amount` is the unit price in minor units of UAH, USD, EUR or CNY. The example costs 7 × 10.50
  UAH = 73.50 UAH. `rate` represents UAH per currency unit multiplied by 10,000. Optional `paid` is
  the actual unit cost in UAH kopecks. Use zero rate only with known `paid`. Preserve the original
  currency and amount. Never invent a rate.
- The store goes in `group`. Optional line details include `seller`, `sellerUrl`, `url`, `delivery`,
  `tracking` and `lineId`. Keep separate lines for different prices or sellers.

```json
{
  "kind":"expense","name":"First build","date":"2026-01-05","project":4,
  "lines":[{"component":12,"quantity":2}]
}
```

Verify the project and available quantities. An expense consumes stock immediately. Never post a
plan as an expense. Stop on insufficient stock.

## Preview and review

Use one input source. The CLI accepts stdin or `--file PATH`. Keep the preview and token local. Set
`skill` to the directory containing this skill's `SKILL.md`. Use the filter bundled with this
version of the skill. Check that the preview contains `after`, `receipt` and `balances` before
continuing. Without jq, inspect the same fields locally.

```sh
preview=$(printf '%s\n' "$draft" | "$app" records create) || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Review the full record, including links and prices. Compare `receipt` and every component's `before`
and `after` with the intended movement. Repeated purchase lines share one balance row. Stop on
discrepancies. In manual mode, show the changes and wait. In every mode, require explicit intent for
any stock movement. A token alone never grants permission.

## Save the approved draft and verify

Only after review, repeat the identical draft with the preview token. Never append this block to a
preview-only request. If the shell state is lost, preview again.

```sh
token=$(printf '%s\n' "$preview" | jq -er 'select(.dryRun == true) | .token | strings | select(length > 0)') || exit 1
saved=$(printf '%s\n' "$draft" | "$app" records create --confirm "$token") || exit 1
record=$(printf '%s\n' "$saved" | jq -er 'select(.dryRun == false) | .after.id') || exit 1
"$app" records get "$record"
```

Check the saved ID, kind, revision and requested fields. Compare the returned balances with the
preview. Read `stock list --component ID` for each affected card. If the preview expires, inspect
the latest records and prepare a fresh preview. Review any differences before saving. Each save
commits separately. If interrupted, reconcile saved IDs before resuming.
