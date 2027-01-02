# Desktop workflow audit

## Repeatable operation checks

Run `mise run test` for Rust, CLI and Bun tests. Run `python3 -B tools/webkit/workflows.py` on macOS
for the desktop path. The latter builds the current frontend and a hidden host, creates a temporary
profile with 10,000 components and disables live rate requests. It drives all eight sections and
checks the saved SQLite database after the host exits.

The stock fixture begins with six units and an expense of two. Cancelling a five-unit receipt must
leave four units. Posting two lines for the same component brings the balance to nine. Reversing the
expense restores eleven units. Other checks cover keyboard search and card edits, field order, note
drafts and editing search results, project deletion, unit prices and the settings menu in both
sidebar modes. The hidden host schedules animation callbacks for Mantine overlays. This does not
measure visible animation timing.

Run the three optional offline scale tests from `src-tauri` with
`/usr/bin/time -l cargo test --locked -p diycat-core --lib -- --ignored --test-threads=1`. The
separate live rate test contacts external providers and is excluded from offline checks.

## Native navigation measurements

The isolated macOS arm64 debug host uses scripted pickers and offline exchange rates. The checks
cover the production frontend with test data. They do not measure startup of the installed app. The
optional network test contacts NBU and Minfin. The suite exercises rejected and unacknowledged
writes offline. Live checks run separately. An isolated Rust probe verified libSQL publication,
reopen and pull into a second copy, Cloudinary upload, digest-checked download and a missing image.
Invalid credentials left the saved providers unchanged. The client rejected an invalid Minfin key. A
successful keyed quote remains unverified.

The isolated WebKit host completed all 11 workflow stages including cancellation and confirmation of
a shared article. Both the source and restored library retained separate card IDs. In a separate run
of `run.py projects --step 30 --batches 4`, the first view took 1.887 s. After 120 round trips the
catalog retained the original row and 812 DOM nodes. The final rolling median was 29 ms. WebKit
footprint after each seven-second pause was 119.02, 118.34, 119.50 and 123.05 MiB. After 27 seconds
it was 121.17 MiB. Evicting the view reduced it to 102.20 MiB. These figures describe one local run.

## Visual reference and review scope

A temporary Tauri host loaded the production frontend in macOS WKWebView and accessed isolated
SQLite fixtures through the application commands. The hidden host used a frame callback fallback,
offline rates and native snapshots. No interface images were substituted for application content.
The comparison covered 128 frames at 1360 × 850 points, including three overview frames, 29
component frames, 37 category frames, 16 project frames, 20 purchase frames, 14 expense frames and
nine note frames. An additional 16 captures covered all eight settings sections with the main
sidebar expanded and collapsed. The separate dialog reference board was outside this set.

WKWebView reported a 1360 × 818 content area in the 1360 × 850 window. Measurements used CSS pixels.
All eight settings tabs measured 224 × 45 with a uniform 3 px gap. This intentionally removes the
extra 19 px before the reference lists in the saved design. All seven empty views placed the 280 ×
184 illustration at (635, 208). All 32 centered dialogs matched their reference widths. Their
heights adapt to the number of records and wrapped text. The 1270 px reference lists use vertical
scrolling. The screenshot and release builds produced identical JS and CSS asset names.

The review matched frame IDs, checked visible controls, duplicate captures and loaded images, and
inspected the layout alongside the design. It covered 15 success notifications. A second save of
each newly created project, order and expense produced one row at revision two. The move and undo
checks used the same branch. The fixtures have different text, prices, photos and record counts from
the design. This is a workflow and visual review, not a pixel equality test.

## Named library selectors

An isolated Tauri debug build on macOS arm64 opened a 10,000-component fixture in 1.447 s. Across
120 round trips from Components to Library settings, all four batches kept 863 DOM elements and the
initial catalog row. The final rolling median was 92 ms. After seven seconds idle WebKit used 144,
137, 129 and 153 MiB. Leaving the catalog and settings reduced it to 112 MiB.

A separate run switched between an empty database and the same size catalog 12 times in each
direction. The final median for a round trip including both confirmations was 914 ms. Each batch
returned to 563 DOM elements. WebKit used 151, 194, 233 and 168 MiB after seven seconds idle. The
host stayed below 40 MiB in those samples. These checks exclude native folder pickers. The creation
dialog was checked in Chromium with simulated picker responses. Rust tests exercised directory
validation, saved names and independent CLI selection in temporary folders.

## Repeat the navigation probe

The desktop serializes typed snapshots on a worker. The catalog can retain one companion view. The
Interface and Library panels stay mounted with inactive controls clipped and inert. This avoids
rebuilding both panels on each navigation. Library metadata refreshes on entry.

Use the same synthetic workload across runs. Measure the host and WebContent separately. A stable
number of DOM nodes alone cannot establish that memory use is stable.

Run from the repository root on macOS with dependencies already cached. Each command builds a
temporary copy, seeds its own profile and runs without window activation. Standard output contains
CSV samples. The temporary executable never goes into the application bundle.

```sh
bun run build
python3 -B tools/webkit/run.py interface --step 500 --batches 8 > /tmp/diycat-interface.csv
python3 -B tools/webkit/run.py library --step 250 --batches 8 > /tmp/diycat-library.csv
python3 -B tools/webkit/run.py switch --step 10 --batches 4 > /tmp/diycat-switch.csv
python3 -B tools/webkit/run.py projects --step 1000 --batches 4 > /tmp/diycat-projects.csv
python3 -B tools/webkit/check.py /tmp/diycat-{interface,library,switch,projects}.csv
```

The check compares the first and last seven-second samples with a 32 MiB growth budget each for
WebContent and the host. It also checks the settled element count and catalog row identity on routes
that retain the catalog. Use at least four batches. Inspect intermediate samples and the 27-second
reading before interpreting the result. Background pressure affects the measurements. A passing run
cannot rule out slower growth or a problem that requires a visible window.
