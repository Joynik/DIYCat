# Edit an order or project

For notes and expenses, see [patches and deletion](management.md).

Check `records --help` for `update` before writing. On an older CLI, inspect the existing record
when possible and explain the missing operation. Never create a replacement order or project.

## Select the record

Use [record lookups](reports.md) to resolve the ID. For a purchase compare the order number, store,
date and lines. For a project check the group and current plan. Stop on ambiguous matches.

```sh
current=$("$app" records get "$record") || exit 1
printf '%s\n' "$current" | jq -ce '{id,kind,revision,name,number,group,status,lines}'
```

A patch needs the current `kind` and `revision`. Omit unchanged fields. The CLI preserves photos and
documents. Use [gallery operations](photos.md) for photo edits. Choose only one example below and
adapt the intended change.

### Receive an existing order

Only mark the complete order received when the user confirms delivery of all lines. For a partial
delivery, clarify how to account for the outstanding units. Do not post the whole order. Check the
recorded status first. A received order already contributes to stock.

```sh
patch=$(printf '%s\n' "$current" | jq -ce 'select(.kind=="purchase") |
  {kind,revision,status:"received",expectReceipt:true}') || exit 1
```

Include `expectReceipt` for every purchase update, even a notes edit. It describes whether the
resulting order counts towards stock. Check custom receipt flags in the `purchases` reference list.
Preserve the independent source flag during a transfer. Stop on mismatch. Changing a received order
to pending withdraws its previous quantities and can fail if units have been consumed.

### Update a project

```sh
patch=$(printf '%s\n' "$current" | jq -ce --arg name "$new_name" 'select(.kind=="project") |
  {kind,revision,name:$name}') || exit 1
```

Use the [record field guide](records.md) for allowed keys. Omitting `lines` preserves every line.
Supplying `lines` replaces the entire list. An empty list clears it. Never send a single changed
line in place of a multi-line order. For purchases, retain line IDs, costs, original currencies,
rates, actual payments, links, sellers and tracking for all retained lines. Repeated components can
have distinct prices. For projects, send only `component` and `quantity` on each line. A plan does
not consume stock. Report shortages separately.

## Preview, confirm and verify

Set `skill` to the DIYCat skill directory. Keep the raw preview and token local.

```sh
preview=$(printf '%s\n' "$patch" | "$app" records update "$record") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Compare changed fields and every balance with the user's request. Check removed lines too. Present
the stock effect and respect the session mode. Stop here for a preview-only request. Never treat an
order lookup as permission to receive it.

Only after review and authorization use the same patch and record ID.

```sh
token=$(printf '%s\n' "$preview" | jq -er 'select(.dryRun == true) | .token | strings | select(length > 0)') || exit 1
saved=$(printf '%s\n' "$patch" | "$app" records update "$record" --confirm "$token") || exit 1
printf '%s\n' "$saved" | jq -ce 'select(.dryRun == false) | {id:.after.id,revision:.after.revision,balances}'
"$app" records get "$record"
```

Check the saved revision and changed fields. Verify affected stock or project requirements with
[reports](reports.md). On a conflict, read the record again and rebuild the patch. On an uncertain
result inspect the saved record before considering any retry.
