# Component and project photos

Check `photos --help` and the requested subcommand. Use the exact owner type `component` or
`project` in `owner`. Resolve `id` using the appropriate card or project lookup. Verify identity
before editing. A card and a project can share the same numeric ID.

```sh
gallery=$("$app" photos list "$owner" "$id") || exit 1
printf '%s\n' "$gallery" | jq -ce '{kind,id,revision,photos}'
revision=$(printf '%s\n' "$gallery" | jq -er '.revision') || exit 1
```

Positions start at 1. The first image is the cover. Match by key when rechecking positions. Never
infer the subject from a hash. Ask for clarification when the intended image is ambiguous. A gallery
revision is the owner's current revision.

## Preview one change

Set `skill` to the DIYCat skill folder. In zsh or bash, select **one** command array and adapt it.
Use only local files selected for this task. Quote paths. Keep command arguments separate.

| Intent | Example command array |
| --- | --- |
| Append a photo | `op=(add "$owner" "$id" --file "$source")` |
| Make photo 2 the cover | `op=(move "$owner" "$id" 2 1)` |
| Crop photo 1 | `op=(crop "$owner" "$id" 1 --left 10 --top 5 --right 90 --bottom 95)` |
| Reset photo 1 to its stored frame | `op=(reset "$owner" "$id" 1)` |
| Detach photo 2 | `op=(remove "$owner" "$id" 2)` |

Use a regular PNG, JPEG or WebP file up to 36 MiB. The app applies orientation, limits the long edge
to 2,000 pixels and stores WebP. The source file stays untouched. Bounds are whole percentages of
the stored image measured from the top left. Each span must be at least 5. Moving an image preserves
its crop. Removal detaches the link. A crop reset cannot recover a detached photo.

```sh
preview=$("$app" photos "${op[@]}" --revision "$revision") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Review the target, order, cover, crop and any removed key. Follow the session mode. Stop here for a
preview-only request. Do not substitute removal for resetting a crop.

## Confirm and verify

Only after approval, reuse the complete command and source. Keep the token local.

```sh
token=$(printf '%s\n' "$preview" | jq -er 'select(.dryRun == true) | .token | strings | select(length > 0)') || exit 1
saved=$("$app" photos "${op[@]}" --revision "$revision" --confirm "$token") || exit 1
printf '%s\n' "$saved" | jq -ce 'select(.dryRun == false) | .after'
"$app" photos list "$owner" "$id"
```

Compare revision, keys, order and bounds. Refresh the revision and positions before the next edit.
If the file or library changes, repeat the preview and review differences. A failed or uncertain
save requires a fresh read. Component edits appear in card history. Projects have no card history.

## Export on request

Export writes a file immediately. Use an authorized, unused `.webp` destination outside the library.
Use the latest revision and the chosen position. No export is needed for a metadata check.

```sh
"$app" photos export "$owner" "$id" "$position" --revision "$revision" --output "$destination"
```

The default applies the crop. Add `--uncropped` to export the stored WebP without the crop. The
original input may have higher resolution or a different format. Never overwrite another file.
