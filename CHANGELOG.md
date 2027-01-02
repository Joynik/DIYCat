# Changelog

## Unreleased

## 0.7.0 — 2027-01-02

### Added

- Manage named libraries and choose a separate default for the CLI.
- Connect libSQL, Cloudinary and Minfin from Settings. Store credentials in macOS Keychain.
- Compare component revisions, inspect project history, crop photos and attach documents.
- Map storage locations to organizer bins and review project shortages before ordering parts.
- Preview CSV specification replacement and confirm shared article numbers without merging cards.
- Manage records, photos, documents, settings and library folders through the CLI and DIYCat skill.
- Set note dates through the CLI and check available record fields with `records create --help`.

### Changed

- Redesigned Overview, navigation, editors, dialogs and empty views. Browse components, projects and
  orders in tables or cards with a shared quick view.
- Edit notes beside the title list. Manage reference lists and statuses in expandable groups.
- Track backup schedules, archive history, pinned notes and collapsed categories per library copy.

### Fixed

- Prevent repeated saves and stale writes. Preserve drafts, inherited fields and units.
- Keep repeated order lines distinct and preserve historical prices and stock balances.
- Verify files and stock movements during backup and restore. Keep files after a lost server reply.
- Reduce memory use during navigation and speed up large CSV imports.
- Keep saved libSQL and Cloudinary connections when switching to local storage.
- Show each interface once in component details and quick view.

### Removed

- Removed the local profile, the `settings get --personal` option and automatic legacy upgrades.

## 0.6.0 — 2026-12-14

### Added

- See stock levels, low-stock items, active projects and pending purchases in Overview.
- Expand category branches and see parent folders when searching.
- Generate editable slugs from Russian and Ukrainian names and resolve duplicate slugs.
- Use the DIYCat agent skill for guided CLI edits with compact previews.

### Changed

- Choose a language from a dropdown. Find reference lists and CSV import and export in Settings.
- Edit individual reference values and status codes, and configure specifications in compact rows.

### Fixed

- Remove duplicate and unlabeled sidebar destinations.
- Prepare the initial view before showing the window and avoid reloading the catalog on first focus.

## 0.5.0 — 2026-12-14

### Added

- Reuse category names in different folders and select the correct branch by its full path.
- Open CSV exchange from a card and export legacy labels and value hints for spreadsheets.
- Record creation and update times and show the last update in project details.
- Edit project components and photos from details and save several notes together.
- Preview and confirm mapped standalone Purchase receipts in the CLI with duplicate protection.

### Fixed

- Reject specification names that differ only in case within one category.
- Show native validation, storage and CSV errors in the selected language.
- Split Mantine into a separate bundle to keep the desktop entry point small.
- Translate slug and email labels in Russian and Ukrainian.

## 0.4.0 — 2026-12-14

### Added

- Choose default statuses and the range separator independently of list order.
- Rename inherited fields while preserving values, units and signs on linked cards.
- Inspect linked records and photos, reorder specifications and save orders before adding lines.
- Store a local profile, cache exchange rates and record actual UAH costs alongside foreign prices.
- Customize status names, colors and receiving stages with a preview of stock changes.
- Check local photos and review unused images before removing them.
- Rename categories with linked cards and edit or generate slugs in the desktop editors.
- Review recent orders, sort components, see filtered counts and choose list page sizes.
- Fill expenses from project composition and protect linked projects and categories during deletion.
- Move whole category branches by dragging or choosing a destination across pages.
- Search category names and manage activity independently for projects and categories.
- Reorder notes by dragging or using the move buttons. Each library remembers its order.
- Undo an expense and return its recorded quantities to stock after reviewing the balances.
- Search projects by name or notes and filter by group and status.
- Filter and sort orders and expenses with totals across matching pages.
- Configure empty fields, number signs, range order, partial pairs and custom choices by category.
- Delete notes, unlinked components and purchase orders after reviewing their impact.
- See blocking links and stock changes before confirming deletion.
- Find items across purchase orders by component, seller, order or tracking number.
- Filter by category, status, store or carrier and sort by price, quantity or delivery details.
- Copy a purchase line to record separate prices, sellers and tracking for the same component.
- Configure pending purchase stages, including In transit. Received always adds to stock.

## 0.3.0 — 2026-12-14

### Added

- Configure project and component statuses and their defaults in each local library.
- Preview CSV imports and exports for categories, components and individual cards.
- Reject stale previews and roll back the entire import on validation errors.
- Manage nine ordered reference lists in the local library and format numbers and ranges.
- Attach, reorder and remove project photos using the same gallery as component cards.
- Configure eight specification types, units, defaults, required fields and numeric limits.
- Inspect inherited rules with the CLI `schema` command and validate them during previews and saves.

### Changed

- Separate the Settings page from the sidebar Appearance panel and guide the first action in empty
  sections.

### Fixed

- Keep the accent on primary buttons during hover and offer a draft choice when navigating from an
  editor.

## 0.2.0 — 2026-12-14

### Added

- Duplicate a component as a draft without photos, stock or history.
- Reorder gallery photos by dragging thumbnails or using the arrow buttons.
- Record power requirements, compatibility notes and store links on component cards.
- Organize local categories in a tree and inherit parent fields in the editor and CLI.

### Fixed

- Recover interrupted photo imports on reopen while preserving images used by earlier revisions.

## 0.1.0 — 2026-12-14

### Added

- Start with an empty local library and keep sample fields in demo mode only.
- Prepare Apple Silicon disk images and a Homebrew cask for tagged releases.
- Load visible images on demand and roll back new files after failed imports.
- Bundle a JSON CLI with previews, revision checks, history and component restoration.
- Compare purchases at their recorded rate and the latest available NBU rates.
- Back up, restore and relocate local libraries with verified ZIP snapshots.
- Track project requirements, purchases, receipts, expenses, custom categories and notes.
- Create or reopen a local SQLite library with versioned component cards and WebP photos.
- Keep interface preferences and the library location in `~/.config/diycat/diycat.toml`.
- Record application errors in bounded local logs without including catalog content.
- Explore a macOS preview with nine demo components, grid and list views, filters, favorites,
  storage locations and a component editor.
- Choose English, Russian or Ukrainian, switch themes and customize the accent color.
