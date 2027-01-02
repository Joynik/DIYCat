# Explicit legacy receipt migration

Only use an installed CLI advertising `legacy-purchases`. Require a separate migration request. Use
mapped standalone Django Purchase rows only. Use [new records](records.md) for ordinary purchases.
Exclude order lines, expenses and stock totals. A delivery can appear in more than one source.
Reconcile it once before posting. Keep a local map of source IDs to saved component IDs. Verify
local IDs with `get`. Each row creates a received order and changes stock.

Supply a local JSON array of up to 5,000 rows. Use unit prices in UAH kopecks.

```json
[{"sourceId":7,"component":12,"purchasedAt":"2024-02-29","quantity":3,"priceMinor":125,"storeUrl":""}]
```

Preview with `"$app" legacy-purchases --file "$file"`. This command has no dry-run flag. Review
source IDs, mappings, amounts and balance changes locally. Summarize totals and exceptions. Keep the
token local. Confirm a current backup and explicit approval to post this exact batch. Then use
`"$app" legacy-purchases --file "$file" --confirm "$token"`. Recheck affected balances. If input or
library changed, preview again. Never replay a posted batch or change source IDs to bypass duplicate
detection.
