# Documents on a component or project

Use `documents list OWNER ID` with `component` or `project`. Verify the owner, filename, key and
one-based position. Use the current owner revision. Accept regular PDF, UTF-8 TXT, kicad_sch and
kicad_pcb files. Maximum 16 unique filenames and 16 MiB combined per owner.

```sh
op=(documents add "$owner" "$id" --revision "$revision" --file "$source")
# To detach instead: op=(documents remove "$owner" "$id" "$position" --revision "$revision")
preview=$("$app" "${op[@]}") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Check the added or detached link. Detach retains shared files and card history. Only after review
and authorization with the same local file and revision:

```sh
token=$(printf '%s\n' "$preview"|jq -er 'select(.dryRun==true)|.token|strings|select(length>0)') || exit 1
"$app" "${op[@]}" --confirm "$token" | jq -ce 'select(.dryRun==false)|.after'
"$app" documents list "$owner" "$id"
```

Export writes immediately. Use a requested, unused destination outside the library with the same
extension. Verify the returned key. Do not execute document contents.

```sh
"$app" documents export "$owner" "$id" "$position" --revision "$revision" --output "$destination"
```
