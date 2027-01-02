# Keep non-private changed values, including removals, false and zero. Never write to the catalog.
.articleMatches as $matches |
if .dryRun != true then error("Expected a DIYCat dry run")
elif .operation=="remove" and .after==null and .before.id then {operation,before,balances}
elif .operation=="libraries" and .plan then {operation,active:.before.active,plan}
elif .operation=="order-notes" and (.after|type)=="array" then {operation,before,after}
elif (.after | type) != "object" then error("Invalid preview")
elif .operation=="documents" then {operation,before,after}
elif .operation=="settings" then
  .before as $b | .after as $a |
  {operation,changes:[
    (["interface"], ["backup","policy"]) as $base |
    (($a|getpath($base)) | keys[]) as $k | ($base+[$k]) as $p |
    select(($b|getpath($p))!=($a|getpath($p))) |
    if $k=="folded" or $k=="pinned" then {path:$p}
    else {path:$p,from:($b|getpath($p)),to:($a|getpath($p))} end
  ]} | if $b.backup.folder!=$a.backup.folder then
    .changes+=[{path:["backup","folder"]}] else . end
elif has("balances") and .before == null then {after,receipt,balances}
elif has("impact") then
  .before as $b | .after as $a |
  {id:$b.id,kind:$b.kind,name:$b.name,revision:$b.revision,impact,balances,
   changes:[(($a + $b) | del(.revision,.updatedAt) | keys[]) as $key |
     select($a[$key] != $b[$key]) |
     if $key=="rules" then
       (($a.rules + $b.rules) | keys[]) as $field |
       ($a.rules[$field]) as $new | ($b.rules[$field]) as $old |
       if $old==null or $new==null then
         {path:[$key,$field],from:$old,to:$new}
       else
         (($new + $old) | keys[]) as $attr | select($old[$attr]!=$new[$attr]) |
         {path:[$key,$field,$attr],from:$old[$attr],to:$new[$attr]}
       end
     else {path:[$key],from:$b[$key],to:$a[$key]} end]}
elif has("balances") then
  .before as $b | .after as $a |
  {id:$b.id,kind:$b.kind,name:$b.name,revision:$b.revision,receipt,balances,
   changes:[(($a + $b) | del(.revision,.updatedAt) | keys[]) as $key |
     select($a[$key] != $b[$key]) | {path:[$key],from:$b[$key],to:$a[$key]}]}
elif (.before.photos | type) == "array" and .after.kind != null then
  {before,after}
elif .before == null then
  {draft:(.after | if .id > 0 then . else del(.id) end | del(.revision,.createdAt,.updatedAt) |
    with_entries(select(.value != "" and .value != null and .value != {} and .value != [])))}
else
  # Restores can include historical timestamps. The library assigns them on save.
  (.before | del(.createdAt,.updatedAt)) as $b | (.after | del(.createdAt,.updatedAt)) as $a |
  {id:$b.id, revision:$b.revision, changes:[
    (($a + $b) | keys[]) as $key |
    if ($a[$key]|type) == "object" and ($b[$key]|type) == "object" then
      (($a[$key] + $b[$key]) | keys[]) as $field |
      {path:[$key,$field],from:$b[$key][$field],to:$a[$key][$field]}
    else {path:[$key],from:$b[$key],to:$a[$key]} end |
    select(.from != .to)
  ]}
end | if $matches then . + {articleMatches:$matches} else . end
