# Using DIYCat

## Open a library

Choose **Create in an empty folder** and select a dedicated folder on your Mac. To use an existing
catalog, choose **Open existing library** and select the folder containing `catalog.sqlite3`.

DIYCat reopens the selected library at startup. If the drive is disconnected, reconnect it and open
the existing library again.

A new library starts empty. Open **Categories**, click **Add** and enter a name. Press Enter after
each specification name. After 0.3.0 you can rename a category in its editor. Linked cards follow
the new name. DIYCat stores categories and fields in the local database and includes them in
backups. It never uploads your catalog to GitHub.

After 0.4.0, categories in different folders can share a name. Use the full path in the category
picker to distinguish them. Each folder, including the root, requires distinct category names. Each
category requires distinct local specification names. Both checks ignore case. You can reuse
specification names in another category. An inherited field with the same name keeps its original
rule and one value on the card.

Choose **Explore demo** to try nine sample components. Demo edits disappear when you quit or connect
a library.

## Customize the interface

In builds after 0.2.0, open **Settings** in the sidebar for language, library management, status
lists and backups. Choose English, Russian or Ukrainian. In version 0.2.0, language and library
controls are in **Appearance**.

Open **Appearance** at the bottom of the sidebar to switch between **Light** and **Dark**. Select a
swatch or enter a six-digit hex color under **Accent color**. Press Escape to close the panel.
Changing the appearance preserves the open editor.

When you select a sidebar destination with an editor open, **Keep editing** keeps the draft.
**Discard draft** leaves the editor without saving.

Click the arrow on the sidebar divider to collapse the sidebar. Click it again to restore the
labels.

## Configure statuses (after 0.2.0)

In **Settings**, under **Statuses**, select **Components** or **Projects**. Type a status and click
**Add**. Choose **Default status** or leave it clear to use the first item. Click **Save**. Existing
records keep their status. The editor shows the current status even if it is no longer in the list.
The component filter includes statuses still in use. After 0.3.0 you can edit a display label and
color for each status. Keep the original code unchanged when renaming a label so existing records
use the new label. For purchases, **Received** always adds stock. Enable **Adds stock** on other
stages as needed. Review the stock preview before saving. This changes all matching orders. Removing
a receipt stage reverses its stock effect. DIYCat refuses changes that would produce negative stock.

## Overview and list controls (after 0.3.0)

Use **Settings → Interface → Language** to switch languages. The overview groups component cards by
stock and shows up to five active cards with fewer than five units. Select a card to clear catalog
filters and open it. The overview also shows active project counts, project stages and the five
latest pending orders. Select an order to open it. Use **Sort by** and the arrow in **Components**
to order by ID, name, stock, status or activity. Status counts include all matching pages.

Use **Rows per page** below a long list to choose 20, 25, 50 or 100 records. Selecting a component
keeps its preview on the same page when you change the page size.

## Find a component

1. Open **Components**, press ⌘K and enter a marking such as `BME280`.
2. Select a table row or a photo in the grid.
3. Check the stock and storage location in the preview pane.

For supported organizer locations, the preview highlights the bin. Click the paw in the preview to
mark a favorite. Click the paw beside the search box to show only favorites.

## View linked records (after 0.3.0)

Use the eye button in **Quick view**, on a project, or next to an order or expense line. Select a
thumbnail to inspect another photo. A component shows its specifications, dimensions, project usage,
receipts and expenses. Opening a linked card keeps the current draft intact. Use the external link
buttons to open a store, seller or product in your default browser. The clipboard button copies the
tracking number.

## Create or edit a component

1. Click **Add component**. On the **Details** tab, enter a name and choose a category.
2. Open **Specifications**. The category determines the available fields and units.
3. Add notes, drag photos into the gallery and choose a storage location as needed.
4. Click **Create component** to save the entire card.

```text
Name and category → Specifications → Photos and storage → Save
```

To edit a card, select a component and click **Edit component**. DIYCat saves changes across all
tabs together. Use **Notes** in the sidebar for standalone notes.

Use **Power supply** on the **Specifications** tab for input voltage or power requirements. Use
**Notes** to record compatibility details and a store link.

### Duplicate a component

In **Quick view**, click **Duplicate component**. DIYCat opens a new draft with the same
specifications, interfaces, notes and storage location. Review the name, model and article number.
The copy starts with zero stock, no photos, no favorites and no transaction history. Click
**Create component** to save it or **Cancel** to discard the draft.

### Arrange the gallery

Drag a thumbnail onto another thumbnail or use the up and down arrows to change the order. Click a
thumbnail to make it the cover. Save the card to keep the new order. Cancel to leave the original
gallery unchanged.

## Understand stock

Creating a card describes the component. Receipts and expenses determine how many units you have.

Suppose you order five sensors and have none on hand. Stock stays at zero until you receive the
order. It then rises to five. Planning to use two sensors in a project leaves five in stock.
Recording the two sensors as an expense leaves three.

## Record purchases and expenses

1. Open **Purchases** and click **Add**. Enter the store and order number. After 0.3.0 you can save
   the order header first. A blank name uses the store, number and date.
2. Add each component with its quantity, unit price and currency.
3. When the order arrives, change its status to **Received** and check the stock.
4. In **Projects**, create a project and list the components you need.
5. In **Expenses**, choose the project and record the parts you actually used. After 0.3.0,
   selecting a project fills an empty expense with a copy of its component list. Review quantities
   before saving. Later project edits do not change the saved expense.

To correct a posted expense, open it in **Expenses**. Edit the project, lines, quantities or notes
and click **Save**. Selecting a different project keeps the posted lines for review. DIYCat replaces
the previous stock movement. If the result would be negative, the previous expense and stock remain
unchanged.

```text
Order → Receipt → Stock on hand → Project expense
```

To correct a record, click it in the list and save your changes. DIYCat applies the difference. It
blocks a receipt reversal that would leave negative stock.

## Local profile (after 0.3.0)

Open **Settings → Interface → Local profile** to set your name, email and avatar. These fields are
optional. They stay in the local settings file. A profile does not create an online account.

## Compare exchange rates

When you open a purchase form, DIYCat requests USD, EUR and CNY rates from the National Bank of
Ukraine (NBU). Select the currency after the rates load or enter the rate manually. For a past
purchase, enter the rate you actually paid.

Below the original total, DIYCat shows the equivalent at the NBU rates for the displayed date.
Viewing this comparison preserves the recorded rate.

After 0.3.0, enter **Paid per unit · UAH** for an exact historical price alongside the original
foreign price. In **Settings → Interface → Exchange rates**, select a catalog currency for an
additional equivalent on purchase totals. Enter a manual USD or EUR rate or request a cash quote
with **Minfin**. Clear the override to use the NBU again. If the NBU is offline, DIYCat labels the
last saved quote as cached. Check the date before recording an order.

## Find categories and change activity (after 0.3.0)

In **Categories**, enter part of a category name in **Search categories**. Matching rows show their
ancestors for context. Clear filters to collapse and expand branches with the arrows. Use
**Activity** to show only active or inactive categories. Select **Clear filters** to see the full
list.

Open a category or project, change **Active category** or **Active project**, and save. New records
start active. Changing activity leaves child categories, components and project expenses intact. If
a record no longer matches your filter, clear the filter to see it again.

## Find projects (after 0.3.0)

Open **Projects** and enter part of a name or note in **Search projects**. Search ignores case and
leading or trailing spaces. Combine the search with **Group**, **Status** and **Activity**. The
group list includes both reference entries and names used on existing projects.

Activity is independent of project status. You can still select inactive projects in **Expenses**.
Projects appear in name order by default. Use **Sort by** and the arrow to change the order. Counts
cover all matching pages. Opening a project and returning to the list keeps your filters. Use
**Clear filters** to restore the full list and default order.

## Filter orders and expenses (after 0.3.0)

Open **Purchases** and select **Orders**. Combine **Store** and **Status** to narrow the list. Sort
by internal order ID, order number, store, status, date or item count. Open **Expenses** to filter
by project and sort by project, notes, date or item count.

Use the arrow to reverse the order. **Clear filters** restores the default order and first page. The
default page size is 25 records. Totals and order status counts cover all matching pages. Each line
counts as one item regardless of quantity. The **Items** tab keeps separate filters.

## Purchase items (after 0.3.0)

Open **Purchases** and choose **Items** to see individual lines across orders. Search by component
name, model, article, seller, order number or tracking number. Filter by category, store, carrier or
status. A parent category includes its descendants. Select a row to edit the order. The list keeps
your filters when you return.

Use **Unit price · UAH** to compare different currencies at their recorded rates. **Original price**
sorts the numeric amounts in their original currencies. Each row shows quantity, unit price and the
line total in hryvnias.

1. Open an order and add a component. Set its quantity, currency and price.
2. Expand **Seller and delivery** to enter the seller, links, carrier and tracking number.
3. Click **Copy item** when another seller offers the same component. Edit the new line and save.
4. Mark the order **Received** when it arrives. The library adds the combined quantities once.

In **Settings**, under **Statuses**, open **Purchases**. Add each pending stage separately. Put the
default first. The built-in codes are `ordered` and `in_transit`. DIYCat always supplies
**Received** separately. Removing a pending stage leaves existing orders unchanged.

## Reorder notes (after 0.3.0)

Open **Notes** and drag the handle on the left of a note. Drop it above or below another note. The
highlighted line shows the insertion point. You can also focus **Move up** or **Move down** with Tab
and press Enter.

DIYCat saves each move immediately in the current library. New notes appear at the top. Editing a
note keeps its position. If another edit changes the list during a move, review the refreshed list
and try again.

## Undo an expense (after 0.3.0)

1. Open **Expenses** and choose **Undo expense** beside the record.
2. Check the expense ID and the current and resulting quantities for each component.
3. Choose **Return to stock** to remove the expense, or **Cancel** to keep it.

DIYCat returns the quantities saved in the expense, even if the project has changed since then. It
leaves the project and purchases intact. If the expense or any affected balance changes during
review, DIYCat rejects the entire operation. Review the refreshed record before trying again. To
post the expense again, create a new record.

## Delete a record (after 0.3.0)

Use the trash button beside a note or an order in **Purchases → Orders**. For a component, select
its card and use the trash button in **Quick view**. Check the name and ID before choosing
**Delete**. Select **Cancel** or press Escape to keep the record.

- Deleting a note removes that note only.
- Use the trash button on an empty category. Move its components and subcategories first.
- Projects with recorded expenses are protected. Removing an unlinked project leaves stock,
  components and image files intact.
- A component linked to a project, purchase or expense cannot be deleted. The dialog lists the
  records that use it. Deleting an unlinked card removes its revision history. Image files stay in
  the library because other cards and projects may use them.
- Deleting a pending order leaves stock unchanged. For a received order, review each component's
  current and resulting quantities. DIYCat blocks the entire operation if any balance would become
  negative. Correct the relevant records first.

Deletion has no undo. Restore a backup into a separate folder if you need an earlier copy. If
another edit changes the record or the affected stock, review the latest values and try again.

## Check photos (after 0.3.0)

Open **Settings → Library → Check photos**. DIYCat checks WebP files used by component cards, their
history and projects. Restore missing or damaged files before cleanup. Review the list of unused
files and confirm deletion only if you no longer need them. DIYCat checks the list again before
deleting files. It skips unrelated files and symbolic links.

## Back up and move a library

1. Open **Settings → Backups** and click **Choose folder · Google Drive**. Select a folder outside
   your library. For cloud backups, choose a folder that Google Drive syncs.
2. Enable **On launch**, **On quit** or **Daily**. For daily backups, set the local hour.
3. Choose how many archives to keep. The default is ten per library.
4. Click **Back up now**. Wait for the ZIP filename, then check the sync status in Google Drive.

```text
Library → SQLite snapshot and files → ZIP verification → Backup folder
```

Daily backups run while the app is open. Automatic backups skip unchanged data. Manual backups count
toward the retention limit. ZIP archives are unencrypted, so restrict access to the destination
folder. Back up your app settings separately.

To restore a backup, click **Restore ZIP**, choose your archive and select a parent folder. To move
your library, click **Copy and switch** and select a parent folder.

Both actions create a new `DIYCat Library` subfolder and switch to it. Choose a destination where
that subfolder does not already exist. The original library remains available.

## Find settings and error logs

In Finder, press ⇧⌘G and enter `~/.config/diycat/`.

- `diycat.toml` stores the language, theme, accent, sidebar and preview state, catalog layout,
  library path and identifier, and backup settings.
- `logs/errors.log` appears after the first recorded error. When the file reaches 1 MiB, DIYCat
  keeps one previous log as `errors.1.log`.

Copy `diycat.toml` to back up the settings. Quit DIYCat before restoring it. Back up the database
and photos together using the library backup feature. If the path changes after restoration, open
the existing library in its new folder.

## Move a category (after 0.3.0)

Drag the handle beside a category onto the top or bottom edge of another row to insert it before or
after that category. Drop in the middle to make it the last child. The outline marks nesting.

For keyboard access or a destination on another page, choose **Move category**. Search the full
tree, choose **Before**, **Inside** or **After**, and select **Move**. Choose **Top level** to
append a branch at the root. Children stay with the branch. DIYCat rejects cycles, stale trees and
incompatible inherited rules. Unranked siblings follow manually ranked ones alphabetically.

## Organize subcategories

**Available since 0.2.0.** Create a top-level category in **Categories**. Add a second category and
select the first under **Parent category**. Clear that field to move a category back to the top
level. Names must be unique across the library. You cannot move a category under one of its
descendants.

For example, give **Sensors** a **Supply voltage** field. Add **Temperature sensors** beneath it
with a **Range** field. A component in the subcategory has both fields. Filtering by **Sensors**
includes the whole branch. Moving the branch preserves values already entered on cards.

## Configure specifications

Open **Categories** and edit a category. Type a specification name and press Enter. Expand the field
to choose short text, long text, number, range, pair, yes/no, single choice or multiple choice.
Enter each choice separately. Set a default or mark the field as required. For a number, you can set
inclusive lower and upper limits.

After 0.3.0, expand a field, edit **Field name**, choose **Rename** and save the category. This also
updates component values, units and signs in descendant categories. A conflicting field blocks the
entire change. Removing a field and adding another does not rename it.

After 0.3.0, drag a field or use the arrows to set its display order. Save the category to apply it.

Add units in the order you want them to appear. The first unit is the default. Changing a unit keeps
the number unchanged. Enter the converted number yourself.

Subcategories inherit fields. If two levels define the same name, the highest ancestor wins. DIYCat
rejects changes that invalidate a stored value or unit for a retained field. New required fields can
be filled when you next edit a card.

### Field conditions (after 0.3.0)

Expand a field in the category editor. Subcategories inherit its conditions.

- Enable **Show No when empty** to display a localized No without storing a value or showing a unit.
- For numbers, allow signs before or after the value. Enter a sign on the component card or select
  one from the reference list. Each sign overrides the corresponding category prefix or suffix.
- Ranges accept a single value by default. Disable this option to require both endpoints. Turn off
  ascending order for descending ranges. Enable signs to show a plus on positive values. An empty
  separator uses **Default separator** in **Reference lists → Range separators**, then the first
  local separator or an ellipsis.
- Pairs require both values by default. Disable this requirement to keep a single number.
- Single and multiple choice fields accept listed options by default. Disable the restriction to
  enter custom values.

If a stricter rule conflicts with stored values or signs, update the affected cards first.

## Manage reference lists (after 0.2.0)

Open **Settings → Reference lists** and choose a list. Enter a name and click **Add** or press
Enter. Use the pencil and **Apply** to edit an item. Drag items or use arrows to reorder them. Use
the cross to remove an item. Click **Save**. Names must be unique regardless of case and can contain
up to 120 characters. Editing a list leaves previous records unchanged.

- **Manufacturers**, **Interfaces** and **Storage locations** supply the component editor.
  Interfaces and locations have built-in suggestions until you save your own list.
- **Project groups** supplies the project editor. **Stores** supplies the purchase store and line
  sellers. **Delivery services** supplies the carrier on each purchase line.
- **Measurement units**, **Number signs** and **Range separators** supply category specifications.
  Set signs before or after a number, or choose a separator for a range. These settings affect
  display only.

## Attach project images (after 0.2.0)

Open **Projects** and create or edit a project. In **Gallery**, drop PNG, JPEG or WebP files or
click **Choose files**. Click a thumbnail to set the cover. Drag thumbnails or use the arrows to
change their order. Remove a photo with its remove button. Save the project to apply changes.

Removing a photo detaches it from the project. The library retains the image file because other
records or revisions can share it. Library backups include project photos and reference lists.

## Edit a slug (after 0.3.0)

New categories, projects and components get a slug as you type the name. DIYCat transliterates
Russian and Ukrainian letters and adds a number for duplicate slugs. Renaming an existing record
keeps its identifier. Use the pencil to edit the slug. Use the circular arrow to regenerate it. Use
up to 180 ASCII letters, digits, underscores and hyphens. Export fresh CSV files after changing a
slug. Earlier exports may no longer match the record.

## CSV exchange (after 0.2.0)

Open a local library and open **Settings → CSV import**. Choose **Categories**, **Components** or
**Single component**. For the last option, select a card.

### Export

1. Choose **Preview export**. Expand a row to check its values.
2. Choose **Save CSV** and select a new filename ending in `.csv`. Existing files are protected.
3. Keep the `slug` column when editing. It identifies a record across exports and imports.

Exports contain UTF-8 text with a byte-order mark and comma separators. Spreadsheet applications can
change identifiers, dates and leading zeros. Import columns as text when editing. DIYCat prefixes
formula-like text with an apostrophe and reverses this escape on import.

### Import

1. Choose **Preview import** and select a UTF-8 CSV. Use at most 8 MiB, 5,000 records and 500,000
   cells.
2. Check the counts of new, updated and unchanged rows. Expand a row to review the fields.
3. Choose **Cancel** to discard the preview or **Apply import** to save the entire batch. If the
   library changes, preview the file again.

A matching slug updates the existing record. An empty slug creates a record. A duplicate name or
article can prevent creation. Export the target records first to obtain their identifiers. Stock,
favorites and images stay local. Use a library backup to preserve them.

- **Categories** requires `name`. Place parents before children. Use `parent_slug` to link them.
  Legacy exports contain no field definitions. Configure these in the category editor before
  importing components. New exports include `fields` and `rules` for creating categories. Edit
  existing definitions in the app. Rename saved categories in the editor.
- **Components** requires `name` and `category_slug`. Use `spec:Voltage` and `spec_unit:Voltage` for
  a field named Voltage. Use `sign_before:Voltage` and `sign_after:Voltage` for its signs. Use JSON
  arrays or semicolon-separated choices for multiple selections. Empty specification cells in bulk
  imports preserve existing values. Change categories in the editor.
- **Single component** requires one row with the matching slug and a name. This mode edits
  descriptive fields, dimensions and specifications. A blank specification cell clears that value if
  allowed. Omitted columns stay unchanged. Category, location, status, activity, interfaces, power,
  compatibility and store link stay unchanged.

## Card exchange and quick project edits (after 0.4.0)

In a connected library, select a component and choose **Card CSV** in Quick view. Check the selected
component before previewing an import or export. Keep the technical header and both helper rows in
an exported spreadsheet. The second row contains legacy Russian labels. The third lists allowed
values, formats and units. Options can span several categories. The target category controls
validation. Category exports keep their existing format.

Open **View details** on a project to see its last update. Choose **Edit components and photos** to
add components, adjust quantities and manage photos. Save to return to the project details. An older
project shows its update date after its next save.

In **Notes**, choose **Edit notes** to change several titles and texts. Use **New note** to append
another draft. **Save all** writes only new and modified notes. If a changed note has a conflicting
revision, the entire batch stays unsaved. Copy your edits before reloading the library.
