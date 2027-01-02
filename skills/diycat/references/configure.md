# Configure existing categories and lists

Check `records configure --help`. Use [create](records.md) for new records and [cards](cards.md) for
one component's values. Resolve the definition owner before changing a shared field.

```sh
"$app" records list category | jq -c --arg q "$name" '[.[]|select(.name==$q)|{id,parent,categoryKey,categoryOrder}]'
"$app" records get "$id" | jq -c '{id,kind,revision,name,parent,fields}'
```

Use `records list reference` for lists. Select by internal list name. Supply the current `kind` and
`revision`. These independent examples illustrate the patch format.

| Intent | Patch |
| --- | --- |
| Edit one limit | `{"kind":"category","revision":3,"rules":{"Voltage":{"max":"24"}}}` |
| Add Mode after Voltage | `{"kind":"category","revision":3,"fields":["Voltage","Mode"],"rules":{"Mode":{"kind":"radio","options":["A","B"]}}}` |
| Rename and propagate values | `{"kind":"category","revision":3,"fieldRenames":{"Voltage":"Supply"}}` |
| Move or reorder | `{"kind":"category","revision":3,"parent":8,"siblings":[4,12,6]}` |
| Rename a linked store | `{"kind":"reference","revision":2,"fieldRenames":{"Old":"New"}}` |

- Category `name`, `inactive`, `slug` and rule attributes patch independently. Read `schema` for
  inherited rules. Edit local rules on the defining ancestor. Include all local fields in `fields`
  if supplied, using names after renaming. Keep inherited names out. Never drop a field.
- Move separately. Supply destination parent ID or null for root and all destination sibling IDs
  including the moved ID in final order. Check the entire order.
- List arrays and maps replace their previous contents. Merge locally to retain unrelated items. A
  linked rename runs alone, one pair for stores, carriers, groups or status codes. Removing a list
  item leaves historical text. Stop if any order would change receipt state.

```sh
preview=$(printf '%s\n' "$patch" | "$app" records configure "$id") || exit 1
printf '%s\n' "$preview" | jq -ce -f "$skill/scripts/preview.jq" || exit 1
```

Review the diff, renames, sibling order and `impact`. Its component and other record IDs are
rewritten rows. Inherited rules may also affect cards without rewriting them. Save only when
authorized by the selected mode.

```sh
token=$(printf '%s\n' "$preview" | jq -er 'select(.dryRun==true)|.token|strings|select(length>0)') || exit 1
printf '%s\n' "$patch" | "$app" records configure "$id" --confirm "$token" |
  jq -ce 'select(.dryRun==false)|{id:.after.id,revision:.after.revision,impact}'
```

Read back `records get ID`, affected links and the changed schema. Verify stock for purchase
changes.
