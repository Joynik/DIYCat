# Settings and library folders

Use `libraries current` to verify the CLI path and UUID. `libraries list` reports desktop `active`,
inactive `others`, pinned `default` (null means follow desktop) and `effective`. Copies can share a
UUID. Keep paths local. Close the desktop before changing its settings or active library through the
CLI.

For an explicit folder use the same argument array throughout the task. Existing unlisted libraries
also work. An override lasts one command and leaves both selections unchanged.

```sh
target=("$app" --library "$absolute_folder")
"${target[@]}" libraries current
"${target[@]}" stock list | jq 'length'
```

For multi-step edits, use the verified path throughout and recheck the identity before saving. Never
retry against another library. Do not pass `--library` to profile management commands.

The standard app uses `~/.config/diycat/settings.toml`. DIYCat Test uses
`~/.config/diycat/engine/comparison/settings.toml`. Use only CLI commands to change settings.

## Select one operation

| Command | Input and effect |
| --- | --- |
| `libraries set-default` | Pin a registered folder for agents. Desktop selection stays unchanged. |
| `libraries clear-default` | Follow the open desktop library again. Omit `--directory`. |
| `libraries create` | Select a new library in an existing empty directory. |
| `libraries open` | Register an existing library folder and select it. |
| `libraries switch` | Select an exact remembered path after checking the UUID. |
| `libraries relocate` | Supply a destination parent. Create a verified copy, select it and retain the original. |
| `libraries forget` | Remove one inactive path from the list. Files stay on disk. |

Use `--directory "$absolute_path"` except for `clear-default`. Stop if identities differ. Never
delete a source after relocating it. Use [init](transfer.md) only for an explicitly requested
unconfigured profile.

`settings get` returns interface and backup preferences. `settings update` accepts a partial JSON
patch through stdin or `--file`. Allowed sections:

- `interface` — lang (en/ru/uk), dark, compact, grid (false for table), hide, folded, accent
  (#RRGGBB), currency (UAH/USD/EUR), usd and eur (UAH × 10000, zero clears). A manual rate resets
  its source label.
- `backup.policy` — startup, exit, daily, hour (0–23), keep (1–1000). `backup.folder` takes an
  existing absolute folder outside the libraries or null to disconnect. Changing the folder resets
  backup tracking for all libraries. The policy applies to the active desktop library. Never
  substitute an unrequested destination.

## Preview and apply

```sh
op=(libraries set-default --directory "$absolute_path")
# For a preferences patch instead: op=(settings update --file "$private_patch")
preview=$("$app" "${op[@]}") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Review the plan or settings diff. Private changes show field names only. Verify the exact local
input. Only after authorization, repeat the same operation:

```sh
token=$(printf '%s\n' "$preview"|jq -er 'select(.dryRun==true)|.token|strings|select(length>0)') || exit 1
"$app" "${op[@]}" --confirm "$token" | jq -ce 'select(.dryRun==false)|.after'
```

Verify with `libraries list` or `settings get`. Resolve all IDs and revisions again after switching.
