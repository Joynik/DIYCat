# Desktop workflow audit after 0.4.0

See the [legacy workflow comparison](legacy-parity.md) for coverage gaps and differences.

The audit used synthetic records and temporary libraries. The old Django server and the owner's
library were never opened. The following results describe the tested cases.

| Area | Result |
| --- | --- |
| Inheritance | Moving a branch under incompatible units rolled back. Descendant field renames kept values, signs and units. |
| Field conditions | Tests covered all eight kinds, required and empty states, signed numbers, range ordering, separators, partial pairs and custom choices. |
| Cost | Stored prices, actual UAH payments and revaluation passed. Live NBU and Minfin requests succeeded. |
| Stock | Edits replace earlier postings. Duplicate lines aggregate. Negative balances, stale previews and repeated legacy IDs were rejected. |
| CSV | A synthetic UTF-8 file with legacy headers went through Rust import and export. The old Python row and boolean helpers read the result. |
| Scale | The Rust debug test opened, listed and serialized 10,000 cards in about 318 ms with 10,000 small WebP files. The payload was about 5 MB. |
| Languages | Chromium covered English, Russian and Ukrainian navigation. CSV errors kept their row and field in each language. Native missing-folder alerts passed in Russian and Ukrainian. |
| macOS | The installed 0.2.0 app and the local development bundle created settings and stayed running in separate temporary home directories. |

The Chromium test used a simulated Tauri bridge. It requested eight images during the first view of
10,000 cards. The native checks below used the development bundle. Test times are observations from
one run. Larger images, storage speed and the number of linked records affect performance.

## Native library and photo checks

The macOS folder picker created a library in an empty temporary directory. The native file picker
selected a synthetic PNG for a new project. SQLite stored the project with a reference to the
optimized WebP in the library. After quitting and restarting with the same isolated home directory,
DIYCat reopened the library automatically. Project details showed the update date and photo.

Separate temporary profiles pointed at a missing folder. Both Russian and Ukrainian alerts explained
how to check the drive and path. These checks did not replace or update the installed Homebrew app.

## CSV limitations

Django ignores desktop-only columns such as per-card signs. A return trip through the old database
can lose those fields. Use a ZIP backup for a complete copy. The CSV check did not write to Django.

## Repeating the scale check

Run the optional scale check from `src-tauri` with the following command.

```sh
cargo test --locked --workspace large_photo_library -- --ignored --nocapture
```
