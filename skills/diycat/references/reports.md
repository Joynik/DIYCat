# Read projects, inventory and records

Use the command groups advertised by the selected executable. These examples are alternatives. Use
local IDs returned by the CLI. A project ID is a record ID. A line's `component` is a card ID.

## Project requirements

```sh
"$app" projects list
"$app" projects get "$project"
"$app" projects components "$project" | jq -c '[.[] | select(.shortage > 0) |
  {id,name,required,stock,shortage,location}]'
```

Match by ID, group and status. The list includes inactive projects. `positions` counts lines.
`projects components` compares one full build with current balances in one snapshot. Each row's `id`
identifies a component. A plan reserves nothing. Posted expenses already reduce stock. Do not deduct
them twice or promise that several plans can use the same units simultaneously.

## Current balances

```sh
"$app" stock list --component "$component"
"$app" stock list --location "$location" --below 5
```

The filters combine. Location matches exactly. The threshold excludes 5 and includes zero. An empty
array means no match. A zero balance has a row. If `stock` is absent, inspect `stock` on a known
card with `get`. Avoid inferring library-wide results from a partial search.

## Find records

```sh
"$app" records list "$kind"
"$app" records get "$record"
```

Use a singular kind from `category`, `reference`, `project`, `purchase`, `expense` or `note`. The
list contains summaries. Inspect the full record for lines, category rules or note text. Verify the
returned kind before using the ID. Compare order number, date, store and lines when checking
duplicates. Saved store and carrier names can outlive their reference lists.
