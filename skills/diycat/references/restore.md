# History and restore

Read history only when requested. Select a revision by number, never by array position.

```sh
"$app" history "$id" | jq -c 'map({revision,name,updatedAt})'
"$app" get "$id" | jq -c '{id,revision,name,stock}'
"$app" restore "$id" "$target" --revision "$current" --dry-run |
  jq -ce -f "$skill/scripts/preview.jq"
```

Set `skill` to this skill's directory. Use the current revision from `get` and the requested
historical revision as `target`. Review every difference, including field and photo changes. History
inspection alone never authorizes restore. Follow the session mode for the preview. Repeat with
identical IDs and revision without `--dry-run` or the jq filter. Stop on conflict. Verify the new
revision and restored fields with `get`. Stock still follows recorded movements.
