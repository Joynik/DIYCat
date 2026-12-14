---
name: diycat
description: Search, add, edit or restore DIY components in the active local DIYCat catalog through the bundled macOS CLI. Use for catalog tasks, including Russian and Ukrainian requests.
---

# DIYCat

At the first catalog task in each chat session, ask which mode to use unless already specified. Keep
it until the user changes it.

- Manual — show the exact preview and wait for confirmation before each write.
- Semi-automatic — apply clear individual edits. Confirm ambiguous or bulk changes first.
- Automatic — apply requested edits within the agreed scope and report the results.

Use the executable inside DIYCat.app/Contents/MacOS/diycat. Check --help and categories first. If
available, run schema before editing. Respect inherited rules and preserve existing units. Review
the resolved defaults and units in the dry run. Search by model and article before creating a card.
Read the existing card with get before editing. Use the exact category and field names. Keep units.
Omit uncertain values and cite sources in notes. Never edit the database, settings or photos
directly. Stock comes from purchases and expenses.

Pass one JSON object via stdin to create or update ID. Include the current revision for updates.
Merge existing values before changing that object because the CLI replaces the whole field. Run with
--dry-run first. Compare before and after. Use identical input for the approved write. Stop on
conflicts or duplicates and inspect the current card. Never retry with a new revision blindly.
Verify with get and report IDs, revisions and skipped items. Use history and restore only on
request.
