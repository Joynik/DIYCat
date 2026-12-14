# Keep complete changed values, including removals, false and zero. Never write to the catalog.
if .dryRun != true or (.after | type) != "object" then error("Expected a DIYCat dry run")
elif .before == null then
  {draft:(.after | del(.id,.revision,.createdAt,.updatedAt) |
    with_entries(select(.value != "" and .value != null and .value != {} and .value != [])))}
else
  .before as $b | .after as $a |
  {id:$b.id, revision:$b.revision, changes:[
    (($a + $b) | keys[]) as $key |
    if ($a[$key]|type) == "object" and ($b[$key]|type) == "object" then
      (($a[$key] + $b[$key]) | keys[]) as $field |
      {path:[$key,$field],from:$b[$key][$field],to:$a[$key][$field]}
    else {path:[$key],from:$b[$key],to:$a[$key]} end |
    select(.from != .to)
  ]}
end
