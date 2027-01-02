# Notes, expenses and deletion

Use [new records](records.md) to create. For edits, find the record with `records list note` or
`records list expense` and verify `records get ID`. Follow the [edit protocol](edits.md) with
`records update ID`. These examples use independent records.

```json
{"kind":"note","revision":1,"notes":"Check next month"}
```

```json
{"kind":"expense","revision":2,"date":"2027-01-01","lines":[{"component":7,"quantity":2}]}
```

Notes accept `name`, `notes` and an optional ISO `date`. Expenses accept an ISO date, existing
`project` ID and a full nonempty list of distinct components with positive quantities. Omitted
fields stay intact. An expense consumes stock. Review old and new balances, including omitted rows.
For `records order-notes`, supply all current note pairs in final order as JSON, e.g.
`[[2,1],[1,3]]` for note 2 revision 1 then note 1 revision 3. Verify `noteOrder` on readback.

## Delete one record

Use `records remove KIND ID --revision R` with `component`, `project`, `purchase`, `expense`,
`category` or `note`. Resolve component identity with `get`. All other kinds use `records get`. A
component and a record can share a number. Check links and verify the exact deletion target. Edit
[reference list items](configure.md) separately.

```sh
op=(records remove "$kind" "$id" --revision "$revision")
preview=$("$app" "${op[@]}") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Review the name, file counts, lost history and balance effects. Deleting a receipt withdraws stock.
Deleting an expense restores it. Never remove dependencies to bypass a refusal. A preview alone
grants no permission. Once authorized for this exact deletion:

```sh
token=$(printf '%s\n' "$preview"|jq -er 'select(.dryRun==true)|.token|strings|select(length>0)') || exit 1
"$app" "${op[@]}" --confirm "$token" | jq -ce 'select(.dryRun==false)|{operation,before,balances}'
```

Verify absence in the appropriate list and all affected balances via `stock list`. Never repeat an
uncertain deletion.
