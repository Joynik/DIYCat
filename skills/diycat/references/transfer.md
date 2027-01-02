# Initialize a library or transfer a catalog

Require an explicit request. Use the agreed new library. A comparison build has a separate profile.
Never switch executables to work around a missing command.

Check the configured source before mapping rows. A media folder alone cannot establish ownership,
category rules or stock. If the source is unavailable, ask for its location. Do not search other
storage accounts without permission. Check the destination with `libraries current`, `search ""` and
`records list` for each kind. Pin the verified path with `--library` throughout the transfer.

For a requested fresh profile check `init --help`. Run `"$app" init --directory "$empty_folder"`
once with an existing empty directory and an absolute path. Optionally pass `--profile "$prefs"`
with private interface JSON such as `{"lang":"ru","grid":false}`. Verify the UUID and empty lists.
For a disconnected existing profile ask the user to reconnect in the app.

1. Resolve identities and source receipt flags before writing. Stop on ambiguous links.
2. Create [lists and parent categories](records.md) before dependent records. Keep a private map
   from source type and ID to verified local ID. Preserve category and project `slug` and category
   sibling rank `categoryOrder` where supported.
3. For [cards](cards.md) an optional `slug` and integer `newId` can preserve source identities.
   Create in ascending order. Each ID must exceed all issued IDs and fit 1–2147483647. Gaps are
   permanent. Verify each preview and saved ID. Never change an ID to bypass a duplicate.
4. Preserve order lines, original prices and actual payments. Reconcile every receipt flag and
   balance. Stop on mismatch. Avoid double counting [standalone receipts](receipts.md).
5. Compare local fields via `records get` and effective rules via `schema`. Compare component
   `values`, `units`, `signBefore` and `signAfter` by field name. A project can return balance rows
   with equal before and after counts. Verify that each planned quantity leaves stock unchanged.
6. Preserve the optional note `date` when present. Verify gallery order, covers, totals and links.
   Report missing media, settings and data that require desktop work. Reconcile saved IDs before
   resuming a partial run.
