"""Run native DIYCat interactions against disposable SQLite libraries on macOS."""

import base64
import csv
import hashlib
import json
import selectors
import sqlite3
import subprocess
import tempfile
import tomllib
import zipfile
from contextlib import closing
from pathlib import Path

from pickers import install
from run import BINARY, HERE, ROOT, prepare, seed


def exercise(work, home, env):
    for folder in ("New", "Occupied", "destination", "restore"):
        (home / folder).mkdir()
    sentinel = home / "Occupied/keep.txt"
    sentinel.write_text("preserve")
    images = home / "Catalog/images"
    originals = set(images.glob("*.webp"))
    # A one-pixel WebP with a valid content hash but no database reference.
    data = base64.b64decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")
    orphan = images / (hashlib.sha256(data).hexdigest() + ".webp")
    orphan.write_bytes(data)
    script = "\n".join(
        (HERE / name).read_text()
        for name in ("common.js.in", "desktop.js.in", "workflows.js.in")
    )
    (home / "run.js").write_text(script)
    backup_file = None
    with (
        subprocess.Popen(
            [work / BINARY], env=env, stdout=subprocess.PIPE, bufsize=0
        ) as app,
        selectors.DefaultSelector() as events,
    ):
        events.register(app.stdout, selectors.EVENT_READ)
        try:
            while events.select(timeout=60):
                line = app.stdout.readline()
                if not line:
                    raise RuntimeError("The host exited before the final assertion")
                if not line.startswith(b"TRACE "):
                    continue
                data = json.loads(line[6:])["data"]
                if "error" in data:
                    raise RuntimeError(data)
                if "archive" in data:
                    backup_file = data["archive"]
                print(data["stage"], flush=True)
                if data["stage"] == "done":
                    break
            else:
                raise TimeoutError("No WebKit progress")
        finally:
            app.terminate()
            try:
                app.wait(8)
            except subprocess.TimeoutExpired:
                app.kill()
                app.wait()
    if (
        list(sentinel.parent.iterdir()) != [sentinel]
        or sentinel.read_text() != "preserve"
    ):
        raise AssertionError("Rejected creation changed the occupied folder")
    if len(originals) != 25 or set(images.glob("*.webp")) != originals:
        raise AssertionError("Media cleanup must preserve every referenced image")
    with (home / "export.csv").open(encoding="utf-8-sig", newline="") as exported:
        (row,) = csv.DictReader(exported)
        if row["slug"] != "lab" or json.loads(row["fields"]) != ["Capacity", "Power"]:
            raise AssertionError("Export did not preserve category or field order")
    profile = home / ".config/diycat/engine/comparison/settings.toml"
    settings = tomllib.loads(profile.read_text())
    current = settings["library"]
    key = current["uuid"] + ":" + current["path"]
    if (
        Path(current["path"]) != home / "New"
        or settings["library_names"].get(key) != "Workshop"
        or Path(settings["cli_default"]["path"]) != home / "Second"
    ):
        raise AssertionError("Application or CLI library was not persisted")
    with database(home / "New") as db:
        if db.execute("SELECT count(*) FROM components").fetchone() != (0,):
            raise AssertionError("New library unexpectedly contains catalog data")
    if not backup_file or Path(backup_file).name != backup_file:
        raise AssertionError("Missing backup filename")
    with zipfile.ZipFile(home / "destination" / backup_file) as archive:
        if archive.testzip() is not None:
            raise AssertionError("Damaged archive")
    restored = home / "restore/DIYCat Library"
    verify_catalog(home / "Catalog")
    verify_catalog(restored)
    for image in originals:
        if (restored / "images" / image.name).read_bytes() != image.read_bytes():
            raise AssertionError("Restore did not preserve original image bytes")
    print("verified CSV, ZIP, settings, images and three SQLite libraries")


def database(folder):
    uri = (folder / "catalog.sqlite3").as_uri() + "?mode=ro"
    return closing(sqlite3.connect(uri, uri=True))


def verify_catalog(folder):
    with database(folder) as db:
        if db.execute("SELECT count(*) FROM components").fetchone() != (10000,):
            raise AssertionError("Catalog size changed")
        changes = db.execute("SELECT document FROM project_changes").fetchall()
        if len(changes) != 1 or ["notes"] not in json.loads(changes[0][0])["changes"]:
            raise AssertionError("Missing project history")
        category = db.execute(
            "SELECT document FROM entries WHERE kind='category'"
        ).fetchone()
        if not category or json.loads(category[0])["fields"] != ["Capacity", "Power"]:
            raise AssertionError("The reordered fields were not persisted")
        edited = db.execute(
            "SELECT json_extract(document, '$.name') FROM components WHERE json_extract(document,'$.notes')='Calibration'"
        ).fetchall()
        if edited != [("Chip 09998",)]:
            raise AssertionError(f"Edited the wrong component: {edited}")
        matching = db.execute(
            "SELECT json_extract(document,'$.name') FROM components WHERE json_extract(document,'$.article')='A9997' ORDER BY 1"
        ).fetchall()
        if matching != [("Chip 09997",), ("Chip 09998",)]:
            raise AssertionError("Article confirmation must keep both cards")
        receipt = db.execute(
            "SELECT revision, json_extract(document,'$.status') FROM entries WHERE json_extract(document,'$.number')='ST-2'"
        ).fetchall()
        if receipt != [(2, "received")]:
            raise AssertionError(f"Receipt should be committed once: {receipt}")
        balances = db.execute(
            "SELECT component_id, balance FROM stock WHERE balance <> 0"
        ).fetchall()
        if balances != [(9999, 11)]:
            raise AssertionError(
                f"Stock after receipt and expense reversal: {balances}"
            )
        if db.execute("SELECT 1 FROM entries WHERE kind='expense'").fetchone():
            raise AssertionError("Undone expense still present")
        notes = db.execute(
            "SELECT revision, json_extract(document,'$.name'), json_extract(document,'$.notes') FROM entries WHERE kind='note' ORDER BY id"
        ).fetchall()
        if notes != [(3, "Bench", "Filtered edit"), (1, "Other", "Keep me")]:
            raise AssertionError(f"Unexpected persisted notes: {notes}")
        projects = db.execute(
            "SELECT json_extract(document,'$.name') FROM entries WHERE kind='project'"
        ).fetchall()
        if projects != [("Workspace 2",)]:
            raise AssertionError(f"Unexpected remaining projects: {projects}")


if __name__ == "__main__":
    subprocess.run(["bun", "run", "build"], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory(dir="/private/tmp") as temp:
        work = Path(temp)
        prepare(work, dialogs=install)
        home = work / "home"
        home.mkdir()
        exercise(work, home, seed(work, home, workflows=True))
