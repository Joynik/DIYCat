# History and restore

Read history only when requested. Select a revision by number, never by array position.

```sh
"$app" history "$id" | jq -c 'map({revision,name,updatedAt})'
"$app" get "$id" | jq -c '{id,revision,name,stock}'
"$app" restore "$id" "$target" --revision "$current" --dry-run |
  jq -ce -f "$skill/scripts/preview.jq"
```

Set `skill` to this skill's directory. Use the current revision from `get` and the requested
historical revision as `target`. Review every difference, including fields, photos, crop bounds and
document links. The preview filter excludes historical timestamps. The library sets the update time
when it saves the new revision. History inspection alone never authorizes restore. Follow the
session mode for the preview. Repeat with identical IDs and revision without `--dry-run` or the jq
filter. For `articleMatches`, require explicit approval and supply the reviewed token with
`--confirm-article` as described in the [card guide](cards.md#preview-and-verify). Stop on conflict.
Verify the new revision and restored fields with `get`. Stock still follows recorded movements.
