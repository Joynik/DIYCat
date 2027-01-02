# Using DIYCat

[Open a library](#open-a-library) to start. Use the sidebar to switch sections.

| Section | Common tasks |
| --- | --- |
| Overview | [Review inventory, pending orders and project progress](#overview-and-list-controls) |
| Components | [Find a part](#find-a-component) or [edit its card](#create-or-edit-a-component) |
| Categories | [Move a branch](#move-a-category) or [configure fields](#configure-specifications) |
| Projects | [Check availability and history](#find-projects) |
| Purchases | [Record an order](#record-purchases-and-expenses) or [compare items](#purchase-items) |
| Expenses | [Record consumption](#record-purchases-and-expenses) or [return parts to stock](#undo-an-expense) |
| Notes | [Write, pin and reorder notes](#write-and-reorder-notes) |
| Settings | [Customize the interface](#customize-the-interface), [connect services](#connect-services) or [manage backups](#back-up-and-move-a-library) |

## Open a library

Use the welcome screen or **Settings → Library**. A library keeps the database, photos, thumbnails
and documents together in a dedicated writable folder. You can use an external drive.

1. Choose **Create library**, pick an empty folder and confirm or edit the suggested name. DIYCat
   stores the display name in local settings. It does not rename the folder.
2. Use **Open folder** for an existing library containing `catalog.sqlite3`. Select a name in
   **Application library** to switch. DIYCat reopens your last selection at startup.
3. Choose **Libraries** beside the folder buttons to remove a saved shortcut. Confirm
   **Forget folder**. The files stay on disk.

Use **Change location** to copy the current library and switch to the verified copy. The two folders
have independent contents after copying. The CLI follows a relocated library if it was pinned to the
original.

DIYCat keeps pinned notes and collapsed categories separately for each library folder.

To choose the agent's library, open **Settings → Library → CLI library** and select a folder. This
choice stays fixed when you switch the desktop. Choose **Follow the open library** to clear the
fixed choice. Change this choice before forgetting the selected folder. See
[one-off CLI selection](cli.md).

A new library starts empty. Choose **Go to categories** in **Overview** or **Components**. Click
**Create category** and enter a name. Use **Add field** for each specification. You can rename a
category in its editor. Linked cards follow the new name. DIYCat stores categories and fields in the
local database and includes them in backups. It never uploads your catalog to GitHub.

Categories in different folders can share a name. Use the full path in the category picker to
distinguish them. Each folder, including the root, requires distinct category names. Each category
requires distinct local specification names. Both checks ignore case. You can reuse specification
names in another category. An inherited field with the same name keeps its original rule and one
value on the card.

Choose **Explore demo** to try nine sample components. Demo edits disappear when you quit or connect
a library.

## Customize the interface

Open **Settings → Interface** to change the language, theme, accent color or density. Select a
swatch or click **+** to enter a six-digit hex color. The sidebar shows the active database name and
DIYCat version. Open **Settings → About** and click the GitHub icon beside the app name to open the
repository.

When you select a sidebar destination with an editor open, **Keep editing** keeps the draft.
**Discard draft** leaves the editor without saving.

Use the second menu in Settings to switch sections. Open [Reference lists](#manage-reference-lists)
or [Statuses](#configure-statuses) and expand a group to edit it in place. Choose
[CSV import](#csv-exchange) for both import and export.

Click the arrow on the sidebar divider to collapse the sidebar. Click it again to restore the
labels.

## Configure statuses

In **Settings → Statuses**, expand **Components**, **Projects** or **Purchases**. Click **Add** and
type a unique code. Choose **Default status** or leave it clear to use the first item. Click
**Save**. Existing records keep their status. The editor shows the current status even if it is no
longer in the list. The component filter includes statuses still in use. You can edit a display
label and color for each status. Keep the original code unchanged when renaming a label so existing
records use the new label. For purchases, the reserved `received` code always adds stock. Enable
**Adds stock** on other stages as needed. Review the stock preview before saving. This changes all
matching orders. Removing a receipt stage reverses its stock effect. DIYCat refuses changes that
would produce negative stock.

## Overview and list controls

The top row summarizes components, units in stock, projects in progress and orders awaiting receipt.
Choose **Find a component** or press ⌘K to search by name or marking.

- **Pending orders** shows up to four orders. Select one to inspect it.
- **Inventory** separates stock into **In stock**, **Low** and **Out of stock**. The list shows up
  to three active components with fewer than five units. Select one to open it in Components.
- **In progress** and **Planned** show up to three projects each.

### List controls

Use **Sort by** and the arrow in **Components** to order by ID, name, stock, status or activity.
Status counts include all matching pages.

Use **Rows per page** below a long list to choose 20, 25, 50 or 100 records. Selecting a component
keeps its preview on the same page when you change the page size.

## Inspect records and inherited fields

Check the selected library name at the bottom of the sidebar before reviewing records.

The component list shows IDs and models. Open a parent under **Inherited fields** in a category
draft to inspect its rules without leaving the editor. Close the dialog to return to the draft.

Purchase rows show order IDs and position counts. Sorting the positions in the editor only changes
their display order. Edits stay attached to the selected position, even when two positions refer to
the same component.

## Browse tables and cards

In **Components**, switch between the table and the photo grid. Changing the layout keeps the
selection, search text and filters. The sidebar and quick view collapse independently.

In **Projects**, **Purchases** and **Expenses**, expand a row to inspect its lines, or switch to a
side preview. In Projects, filter by **Availability** to find missing parts, complete projects or
empty lists. Open a project to prepare an order for missing parts or draft an expense. Review
quantities before saving. In purchase positions, compare unit prices in UAH using the recorded
rates. The highlight marks the cheapest known price when prices differ.

Press ⌘K to focus search. Open **Filters and sorting** for more criteria. Select a row or card to
preview it. Double-click or press Enter on the focused record to edit it, even with the preview
closed. Space selects a record. A status with zero matches remains available.

DIYCat checks for library changes when the window regains focus and every ten seconds while visible.
Choose **Reload** to read external changes or switch to the library selected by the CLI. Finish
editing first. If a conflict blocks saving, copy your changes, cancel the draft and reload.

### Shortcuts

- Hover over a component or focus it for a moment to preview its specifications in **Quick view**.
  Press Escape to dismiss the preview. Select the component before acting on it. In component or
  project details, select a photo to enlarge it. Confirm removal in the gallery before saving.
- Choose **Save and continue** to keep the current tab open. Save pending changes before opening
  **CSV** in the editor. The editor reloads the card after import.
- In **Categories**, top-level branches start open. Nested branches start closed. Clear the filters
  to use **Collapse all** or **Expand all**. The first count includes direct components. The second
  includes descendants. Each library remembers folded branches. Adding a field with a default also
  fills it on existing cards in that branch.
- Open **Settings → Interface** to change language. Use the CSV shortcut in the component filters or
  category toolbar to start in the corresponding import mode.
- In the note editor, **Discard new note** removes only that draft.

## Find a component

1. Open **Components**, press ⌘K and enter a marking such as `BME280`.
2. Select a table row or a photo in the grid.
3. Check the stock and storage location in the preview pane.

Expand **Organizer** to see the highlighted bin for a mapped code. Other locations appear as text.
Click the paw in the preview to mark a favorite. Click the paw beside the search box to show only
favorites.

## View linked records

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

If another card uses the article number, DIYCat lists the matching names and IDs. Choose
**Keep editing** to correct the draft or **Use this article** to keep separate cards. The check
ignores letter case and surrounding spaces. Saving a card without changing its article number does
not repeat the warning.

To edit a card, select a component and click **Edit component**. DIYCat saves changes across all
tabs together. When changing categories, review the fields that will disappear. Fields inherited
from the same parent keep their values, units and signs. Use **Notes** in the sidebar for standalone
notes.

Use **Power supply** on the **Specifications** tab for input voltage or power requirements. Use
**Notes** to record compatibility details and a store link. Quick view and the full card combine
interface tags with the category's interface list. Shared values appear once. Editing either list
leaves the other intact.

### Duplicate a component

In **Quick view**, click **Duplicate component**. DIYCat opens a new draft with the same
specifications, interfaces, notes and storage location. Review the name, model and article number.
The copy starts with zero stock, no photos or documents, no favorites and no transaction history.
Click **Create component** to save it or **Cancel** to discard the draft.

### Arrange the gallery

Drag a thumbnail onto another thumbnail or use the up and down arrows to change the order. Click a
thumbnail to make it the cover. Save the card to keep the new order. Cancel to leave the original
gallery unchanged. Wait for a batch to finish before rearranging or deleting photos. Use PNG, JPEG
or WebP. Keep new images in the draft below 36 MiB combined. Save between large batches.

### Crop a preview

In the component or project gallery, click **Crop photo** beside a thumbnail. Adjust the horizontal
and vertical ranges with the handles or arrow keys. Compare the frame on the left with the preview
on the right. Choose **Apply** and save the record. Reordering a photo moves its crop with it.

To undo a crop, open the same dialog, click **Reset crop**, apply and save. Enlarging a photo in
**View details** always shows the full stored WebP. The original file on your Mac stays unchanged.

### Attach a document

Open the editor for a component or project in a connected library. Under **Documents**, choose
**Attach**. Use PDF, UTF-8 TXT, KiCad schematics (`.kicad_sch`) or boards (`.kicad_pcb`). Each
record accepts up to 16 files totaling at most 16 MiB. Use unique filenames, ignoring case.
**Unsaved** marks draft files. Save the record to import them, or cancel to discard the changes.

In the editor or **View details**, use **Save a copy** to export a saved file. Choose a new filename
outside the library with the same extension. DIYCat verifies the contents before writing a copy.
**Detach** removes the link after confirmation and saving. The stored file remains in the library
and backups. Other records and earlier card versions can still use that file.

### Compare component revisions

Open **View details → Change history** on a saved component. Select a revision to see its changes
from the previous one. The first revision shows initial values. The arrows move between pages of 20
revisions. The list starts at the revision displayed on the card.

History shows previous photos and documents. Enlarge an image or save a copy of an earlier
attachment. Stock follows recorded movements. Changing a card or reading its history never changes
stock. The desktop history is read-only. See
[CLI restore](cli.md#edit-a-card-and-restore-a-revision) for a preview before reapplying a revision.

Use ZIP for complete backups. CSV excludes photos, crops, documents and revision history.

## Understand stock

Creating a card describes the component. Receipts and expenses determine how many units you have.

Suppose you order five sensors and have none on hand. Stock stays at zero until you receive the
order. It then rises to five. Planning to use two sensors in a project leaves five in stock.
Recording the two sensors as an expense leaves three.

## Record purchases and expenses

When you create a project, order or write-off, the editor stays open after the first save. The new
record already exists. Saving again updates that record. Use the section name in the header to
return to the journal. Editing from **Split view** preserves that view.

1. Open **Purchases** and click **Add order** or **Add**. Enter the date, store and order number.
   You can save the order header first. A blank name uses the store, number and date.
2. Click **Add component**, choose a category if needed and search for the component. Set its
   quantity. Click the pencil on the line to edit price, currency, seller and delivery. Click
   **Apply** to update the draft. Save the order to record the changes.
3. When the order arrives, change its status to **Received** and check the stock.
4. In **Projects**, create a project and list the components you need.
5. In **Expenses**, choose the project and record the parts you actually used. Selecting a project
   fills an empty expense with a copy of its component list. Review quantities before saving. Later
   project edits do not change the saved expense.

To correct a posted expense, open it in **Expenses**. Edit the project, lines, quantities or notes
and click **Save**. Selecting a different project keeps the posted lines for review. DIYCat replaces
the previous stock movement. If the result would be negative, the previous expense and stock remain
unchanged.

```text
Order → Receipt → Stock on hand → Project expense
```

To correct an order, select it, choose **Edit** and save your changes. DIYCat applies the
difference. It blocks a receipt reversal that would leave negative stock.

### Inspect orders

Choose **Split view** and select an order. Open **Details → Prices and delivery** to search and sort
positions without changing the saved order. **Receive order** previews the stock before and after
the receipt. Repeated lines for one component count together. Open component details, copy the
product link or copy the tracking number. Choose **Edit order** to make changes. The **Items** tab
also offers these shortcuts across orders. Choose **Edit** in linked component details to open the
component editor. This action stays hidden while another draft is open.

In a project or purchase, narrow the component search to a category and its descendants.
**Replace component** keeps the edited quantity and purchase details. Copying a line uses the values
in the open editor. Correct invalid prices and rates before you apply, copy or replace. Repeated
components are allowed on separate purchase lines. **Undo removal** restores the last removed line
in the draft.

Type a decimal comma or point. Prices accept up to two decimal places and rates accept four.

## Compare exchange rates

When you open a purchase form, DIYCat requests USD, EUR and CNY rates from the National Bank of
Ukraine (NBU). Select the currency after the rates load or enter the rate manually. For a past
purchase, enter the rate you actually paid.

Each foreign purchase line can show a current UAH equivalent alongside its recorded price. The
comparison identifies the NBU quote date or the date of a manual or Minfin override. Older overrides
without a recorded source show **Settings**. Viewing a comparison preserves the recorded price.

Enter **Paid per unit · UAH** for an exact historical price alongside the original foreign price.
Select **Catalog currency** under **Settings → Interface** to show an additional equivalent on
purchase totals. In **Exchange rates**, select **Custom rates** for manual USD or EUR values and the
**Minfin** buttons. Clearing a quote keeps the fields open. Selecting **NBU** clears both overrides
and ignores pending Minfin responses. If the NBU is offline, DIYCat labels the last saved quote as
cached. Check the date before recording an order.

## Find categories and change activity

In **Categories**, enter part of a category name in **Search categories**. Matching rows show their
ancestors for context. Clear filters to collapse and expand branches with the arrows. Use
**Activity** to show only active or inactive categories. Select **Clear filters** to see the full
list.

Open a category or project, change **Active category** or **Active project**, and save. New records
start active. Changing activity leaves child categories, components and project expenses intact. If
a record no longer matches your filter, clear the filter to see it again.

## Find projects

Use **Split view** to see available quantities and shortages. Open **Project history** for up to 50
recent edits. The log records changes to quantities and status, including linked group and status
renames. File and note edits appear without copies of the contents. Deleting the project also
removes its history.

Open **Projects** and search for part of a name, group or note. Search ignores case and leading or
trailing spaces. Combine the search with **Group**, **Status** and **Activity**. The group list
includes both reference entries and names used on existing projects.

Activity is independent of project status. You can still select inactive projects in **Expenses**.
Projects appear in name order by default. Use **Sort by** and the arrow to change the order. Counts
cover all matching pages. Opening a project and returning to the list keeps your filters. Use
**Clear filters** to restore the full list and default order.

Open **View details** on a project to see its last update. Choose **Edit components and photos** to
add components, adjust quantities and manage photos. Save to return to the project details.

## Filter orders and expenses

Open **Purchases** and select **Orders**. Combine **Store** and **Status** to narrow the list. Sort
by internal order ID, order number, store, status, date or item count. Open **Expenses** to filter
by project and sort by project, notes, date or item count.

Use the arrow to reverse the order. **Clear filters** restores the default order and first page. The
default page size is 25 records. Totals and order status counts cover all matching pages. Each line
counts as one item regardless of quantity. The **Items** tab keeps separate filters.

## Purchase items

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

In **Settings → Statuses**, open **Purchases**. Add each pending stage separately. Put the default
first. The built-in codes are `ordered` and `in_transit`. DIYCat always supplies **Received**
separately. Removing a pending stage leaves existing orders unchanged.

## Write and reorder notes

In **Notes**, search or pin titles in the left column. Select a title there. Read the note on the
right or choose **Edit**. Editing a search result keeps that note selected. Switch titles to edit
multiple notes. Choose **New note** to add a draft in the same editor. Use **Save** for one change.
**Save all** writes only new and modified notes. If a changed note has a conflicting revision, the
entire batch stays unsaved. Copy your edits before reloading the library.

Use the note menu to delete a note. Choose **Reset search** when no notes match.

To sort multiple notes, choose **Reorder** and drag the handle on the left of a note. Drop it above
or below another note. The highlighted line shows the insertion point. You can also focus
**Move up** or **Move down** with Tab and press Enter.

DIYCat saves each move immediately in the current library. New notes appear at the top. Editing a
note keeps its position. If another edit changes the list during a move, review the refreshed list
and try again.

## Undo an expense

1. Open **Expenses** and choose **Undo expense** beside the record.
2. Check the expense ID and the current and resulting quantities for each component.
3. Choose **Return to stock** to remove the expense, or **Cancel** to keep it.

DIYCat returns the quantities saved in the expense, even if the project has changed since then. It
leaves the project and purchases intact. If the expense or any affected balance changes during
review, DIYCat rejects the entire operation. Review the refreshed record before trying again. To
post the expense again, create a new record.

## Delete a record

Use the trash button in the selected note or in the selected order's **Quick view**. For a
component, select its card and use the trash button in **Quick view**. Check the name and ID before
choosing **Delete**. Select **Cancel** or press Escape to keep the record.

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

## Check photos and documents

Open **Settings → Library → Check**. DIYCat checks photos and documents linked to components,
component history and projects. Restore missing or damaged files before cleanup. Cleanup removes
only unused photos. For a synced library, connect to the service and make sure the local catalog is
current first. Review the list before confirming. DIYCat checks it again before deletion and skips
unrelated files and symbolic links.

## Connect services

Open **Settings → API and services**. Expand a service, choose a provider, enter its connection
details and test it. Saving a remote connection checks it again. DIYCat stores credentials in macOS
Keychain. Switching to SQLite or disk keeps the saved libSQL URL or Cloudinary cloud name and
disables remote access. Select the remote provider again and leave the credential fields empty to
reuse the saved connection. Enter new credentials when changing the URL or cloud name. Switching
providers does not delete data already sent to a provider.

- **Exchange rates** applies to the app. The Minfin page provides cash rates. The API key enables
  interbank selling rates for USD and EUR. These rates can differ.
- **Database** defaults to SQLite. To connect libSQL, enter the database URL and token. Confirm the
  initial upload only if you want to send the catalog and its history to that database. DIYCat keeps
  a local copy. Remote writes require a connection. Reload the library if another writer changes the
  catalog. Conflicting versions stop synchronization. The catalog limit is 12 MiB, excluding
  attachments. Start another Mac from an identical library copy.
- **Images** defaults to disk. Cloudinary requires a cloud name, API key and secret. DIYCat uploads
  new component and project photos added in the desktop editor and keeps local files. Existing
  photos and CLI imports are not uploaded automatically.

Database and image settings belong to the selected library location. Keep ZIP backups even when
using remote services. A remote catalog alone cannot restore your files.

## Back up and move a library

1. Open **Settings → Backups** and click **Choose folder**. Select a folder outside your library.
   For cloud backups, choose a folder that Google Drive syncs.
2. Enable **On launch**, **On quit** or **Daily**. For daily backups, set the local hour.
3. Choose how many archives to keep. The default is ten per library.
4. Click **Back up now**. Check the archive time and size. Open the folder in Finder to inspect the
   ZIP.

```text
Library → SQLite snapshot and files → ZIP verification → Backup folder
```

Choose a backup folder outside all saved libraries. An invalid choice keeps your previous folder.
All libraries share the destination. Each library folder has its own schedule, retention limit and
archive history. Set these again for a restored or relocated copy. Its backups leave the original
folder’s archives untouched.

Daily backups run while the app is open. Automatic backups skip unchanged data. Manual backups count
toward the retention limit. ZIP archives are unencrypted, so restrict access to the destination
folder. Back up your app settings separately.

To restore a backup, click **Restore ZIP**, choose your archive and select a parent folder. To move
your library, choose **Settings → Library → Change location** and select a parent folder.

Confirm the source and destination before switching. A missing historical photo can block
verification even if the current card looks correct. Use **Check** to locate the problem.

Both actions create a new `DIYCat Library` subfolder and switch to it. Choose a destination where
that subfolder does not already exist. The original library remains available.

## Find settings and error logs

In Finder, press ⇧⌘G and enter `~/.config/diycat/`.

- `settings.toml` stores the language, theme, accent, sidebar and preview state, catalog layout,
  library names, paths and identifiers, and backup settings.
- `logs/errors.log` appears after the first recorded error. When the file reaches 1 MiB, DIYCat
  keeps one previous log as `errors.1.log`.

Copy `settings.toml` to back up the settings. Quit DIYCat before restoring it. Back up the database
and photos together using the library backup feature. If the path changes after restoration, open
the existing library in its new folder.

## Move a category

Drag the handle beside a category onto the top or bottom edge of another row to insert it before or
after that category. Drop in the middle to make it the last child. The outline marks nesting.

For keyboard access or a destination on another page, choose **Move category**. Search the full
tree, choose **Before**, **Inside** or **After**, and select **Move**. Choose **Top level** to
append a branch at the root. Children stay with the branch. DIYCat rejects cycles, stale trees and
incompatible inherited rules. Unranked siblings follow manually ranked ones alphabetically. Choose
**Undo** in the confirmation message to return the branch to its previous position.

## Organize subcategories

Create a top-level category in **Categories**. Add a second category and select the first under
**Parent category**. Clear that field to move a category back to the top level. Names must be unique
across the library. You cannot move a category under one of its descendants.

For example, give **Sensors** a **Supply voltage** field. Add **Temperature sensors** beneath it
with a **Range** field. A component in the subcategory has both fields. Filtering by **Sensors**
includes the whole branch. Moving the branch preserves values already entered on cards.

## Configure specifications

Open **Categories**, edit a category and choose **Add field**. Enter a name in the right pane.
Choose short text, long text, number, range, pair, yes/no, single choice or multiple choice. Enter
each choice separately. Set a default or mark the field as required. For a number, you can set
inclusive lower and upper limits. Choose **Add** to keep the new field in the category draft. Choose
**Save** to commit the category. Cancel an unfinished field before leaving the field editor.

Expand a field, edit **Field name**, choose **Rename** and save the category. This also updates
component values, units and signs in descendant categories. A conflicting field blocks the entire
change. Removing a field and adding another does not rename it.

Drag a field or use the arrows to set its display order. Save the category to apply it.

Add units in the order you want them to appear. The first unit is the default. Changing a unit keeps
the number unchanged. Enter the converted number yourself. With an empty value, use **Clear unit**
to remove a saved unit, even when the field offers only one. Entering a measurement with no selected
unit assigns the first unit.

Subcategories inherit fields. If two levels define the same name, the highest ancestor wins. DIYCat
rejects changes that invalidate a stored value or unit for a retained field. New required fields can
be filled when you next edit a card.

### Field conditions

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

## Map storage bins

1. Open **Settings → Reference lists → Organizers** and choose **Add organizer**.
2. Enter a unique name. Select 1 to 12 rows and 1 to 12 columns.
3. Select a bin. Choose an existing location or enter a code such as `A-03`. Repeat for other bins.
4. Save the layout. Choose the same location on a component to see its bin in the preview and
   editor.

```text
Organizer → Bin → Storage code ← Component
```

Each code can identify one bin across the library. Multiple components can share that code. The
match uses the exact spelling on the component. Leave unused bins empty. Clear mapped edge bins
before shrinking a layout. Removing a layout leaves all component locations intact.

Before the first custom save, codes such as `A-03` use the built-in two-row illustration. Saving
custom layouts replaces this illustration for the library. Removing the last layout leaves text
locations. ZIP backups include layouts. Component CSV files carry only the location text.

## Manage reference lists

Open **Settings → Reference lists** and expand a list. Click **Add** to insert a row or edit a value
directly. Drag rows or use the arrows to reorder them. Use the trash button to remove a row. Click
**Save** in that list. Collapsing a list keeps pending edits until you save or cancel. Names must be
unique regardless of case and can contain up to 120 characters. Editing a list leaves previous
records unchanged.

Save your list first. Choose **Rename in linked records** under **Reference lists** or **Statuses**.
Select the list and old value. Enter the replacement, check the affected count and sample names,
then choose **Apply rename**. This updates project groups, order stores, delivery services or status
codes. Store changes keep individual seller names. For project statuses `planned` and `in_progress`,
edit the display name. DIYCat preserves these codes so the projects stay in their Overview sections.

- **Manufacturers**, **Interfaces** and **Storage locations** supply the component editor.
  Interfaces and locations start with built-in suggestions. Custom layouts add their mapped codes.
- **Project groups** supplies the project editor. **Stores** supplies the purchase store and line
  sellers. **Delivery services** supplies the carrier on each purchase line.
- **Measurement units**, **Number signs** and **Range separators** supply category specifications.
  Set signs before or after a number, or choose a separator for a range. These settings affect
  display only.

## Attach project images

Open **Projects** and create or edit a project. In **Gallery**, drop PNG, JPEG or WebP files or
click **Choose files**. Click a thumbnail to set the cover. Drag thumbnails or use the arrows to
change their order. Remove a photo with its remove button. Save the project to apply changes.

Removing a photo detaches it from the project. The library retains the image file because other
records or revisions can share it. Library backups include project photos and reference lists.

## Edit a slug

New categories, projects and components get a slug as you type the name. DIYCat transliterates
Russian and Ukrainian letters and adds a number for duplicate slugs. Renaming an existing record
keeps its identifier. Use the pencil to edit the slug. Use the circular arrow to regenerate it. Use
up to 180 ASCII letters, digits, underscores and hyphens. Export fresh CSV files after changing a
slug. Earlier exports may no longer match the record.

## CSV exchange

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

A matching slug updates the existing record. An empty slug creates a record. A duplicate name can
prevent creation. Review **Shared articles** in the preview. Choose
**Confirm shared articles and apply** to keep the cards separate or cancel to correct the file. A
single-card file needs a category with known fields. Export the target records first to obtain their
identifiers. Stock, favorites and images stay local. Use a library backup to preserve them.

- **Categories** requires `name`. Place parents before children. Use `parent_slug` to link them.
  Legacy exports contain no field definitions. Configure these in the category editor before
  importing components. DIYCat exports include `fields` and `rules` for creating categories. Edit
  existing definitions in the app. A matching slug can rename a category and update linked cards.
  Exports follow the manual tree order.
- **Components** requires `name` and `category_slug`. Use `spec:Voltage` and `spec_unit:Voltage` for
  a field named Voltage. Use `sign_before:Voltage` and `sign_after:Voltage` for its signs. Use JSON
  arrays or semicolon-separated choices for multiple selections. Empty specification cells in bulk
  imports preserve existing values. Supply the new value when changing the unit of a saved
  measurement. A unit can be stored without a measurement. Values for retired fields can be
  reimported unchanged. Restore the field definition before editing those values. Bulk imports can
  move a card if every stored specification comes from a shared ancestor. Use the editor for other
  moves. Exports list components alphabetically and use JSON when a choice contains a semicolon.
- **Single component** requires exactly one match by slug with a name. DIYCat ignores other records
  in the same file. This mode edits descriptive fields, dimensions and specifications. A blank
  specification cell clears that value if allowed. Omitted columns keep their values, including
  units. Category, location, status, activity, interfaces, power, compatibility and store link stay
  unchanged.

### Replace specifications on one card

1. Open **Single component** and preview a CSV file. The first preview preserves omitted fields.
2. Choose **Preview replacement** to reset omitted specifications in the current category, including
   inherited fields. Check units and signs. A retained value without a unit can use the first
   allowed unit. A required field cannot be cleared.
3. Review each changed value. Choose **Keep omitted fields** to return to the partial preview or
   **Apply replacement** to save the displayed changes. The next import starts in partial mode.

### Exchange one card

In a connected library, select a component and choose **Card CSV** in Quick view. Check the selected
component before previewing an import or export. Keep the technical header and both helper rows in
an exported spreadsheet. The second row contains legacy Russian labels. The third lists allowed
values, formats and units. Options can span several categories. The target category controls
validation. Category exports keep their existing format.
