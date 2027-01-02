"""Build a temporary non-activating macOS test host. Use the current dist assets."""

import argparse
import base64
import csv
import ctypes
import json
import os
import plistlib
import selectors
import shutil
import struct
import subprocess as sp
import tempfile
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BINARY = Path("Probe.app/Contents/MacOS/WKProbe")


def replace_once(src, before, after):
    if src.count(before) != 1:
        raise RuntimeError(f"Test hook changed: {before}")
    return src.replace(before, after)


def prepare(work, *, dialogs=None):
    crate = work / "src-tauri"
    crate.mkdir(exist_ok=True)
    for file in ("Cargo.toml", "Cargo.lock", "build.rs"):
        shutil.copyfile(ROOT / "src-tauri" / file, crate / file)
    for folder in ("src", "crates", "icons"):
        shutil.copytree(ROOT / "src-tauri" / folder, crate / folder, dirs_exist_ok=True)
    shutil.copytree(ROOT / "dist", work / "dist", dirs_exist_ok=True)
    config = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text())
    config["identifier"] = "com.joynik.diycat.wkprobe"
    config["build"] = {"frontendDist": "../dist"}
    (window,) = config["app"]["windows"]
    window.update(visible=False, focus=False, skipTaskbar=True, backgroundThrottling="disabled")
    (crate / "tauri.conf.json").write_text(json.dumps(config))
    path = crate / "src/main.rs"
    src = path.read_text()
    start = src.index("#[tauri::command]\nfn show_ready_window")
    end = src.index("fn main() {", start)
    src = src[:start] + (HERE / "probe.rs").read_text() + "\n" + src[end:]
    for before, after in [
        ("fn profile_dir(home: ", "fn profile_dir(_home: "),
        ('home.join(".config/diycat")', 'probe_home().join(".config/diycat")'),
        (
            'background("load_photo", move || {',
            'if thumbnail { THUMBS.fetch_add(1, std::sync::atomic::Ordering::Relaxed); }\n    background("load_photo", move || {',
        ),
        (
            "fn main() {",
            'fn main() {\n if std::env::var_os("WK_SEED").is_some() {seed().unwrap();return;}',
        ),
        ("    tauri::Builder::default()", "    let mut app = tauri::Builder::default()"),
        ("            show_ready_window,", "            show_ready_window, pulse,"),
        (
            '.expect("Failed to start DIYCat")',
            '.expect("Failed to start DIYCat");\n app.set_activation_policy(tauri::ActivationPolicy::Prohibited);\n app.set_dock_visibility(false);\n app',
        ),
    ]:
        src = replace_once(src, before, after)
    path.write_text(src)
    if dialogs:
        dialogs(crate)
    rates = crate / "src/rates.rs"
    src = rates.read_text()
    for fn in ["async fn fetch()", "pub fn cash_rate("]:
        idx = src.index("{", src.index(fn)) + 1
        src = (
            src[:idx]
            + '\n if std::env::var_os("WK_HOME").is_some(){return Err("Offline".into());}'
            + src[idx:]
        )
    rates.write_text(src)
    env = dict(os.environ, DIYCAT_COMPARISON="1", CARGO_BUILD_BUILD_DIR=str(work / "build"))
    sp.run(
        [
            "cargo",
            "build",
            "--offline",
            "--locked",
            "--features",
            "tauri/custom-protocol",
            "--target-dir",
            work / "target",
        ],
        cwd=crate,
        env=env,
        check=True,
    )
    binary = work / BINARY
    binary.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(work / "target/debug/diycat", binary)
    info = {
        "CFBundleExecutable": binary.name,
        "CFBundleIdentifier": config["identifier"],
        "CFBundleName": binary.name,
        "CFBundlePackageType": "APPL",
        "LSBackgroundOnly": True,
        "LSUIElement": True,
    }
    (binary.parents[1] / "Info.plist").write_bytes(plistlib.dumps(info))
    sp.run(["codesign", "--force", "--sign", "-", binary.parents[2]], check=True)


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def seed(work, home, *, workflows=False):
    for i in range(25):
        pixels = b"".join(b"\0" + bytes((i * 9, y, 73)) * 256 for y in range(256))
        header = struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)
        png = (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(pixels))
            + chunk(b"IEND", b"")
        )
        (home / f"p{i}").write_bytes(b"data:image/png;base64," + base64.b64encode(png))
    env = dict(os.environ, HOME=str(home), CFFIXED_USER_HOME=str(home), WK_HOME=str(home))
    if workflows:
        env["WK_WORKFLOWS"] = "1"
    sp.run([work / BINARY], env=dict(env, WK_SEED="1"), check=True)
    return env


def webkit():
    rows = sp.check_output(["ps", "-axo", "pid=,comm="], text=True).splitlines()
    return {
        int(pid): Path(command).name
        for row in rows
        if "com.apple.WebKit." in row
        for pid, command in [row.strip().split(None, 1)]
    }


def memory(pid):
    # rusage_info_v2 starts with a 16-byte UUID and 18 uint64_t fields.
    info = (ctypes.c_uint64 * 20)()
    if ctypes.CDLL("/usr/lib/libproc.dylib").proc_pid_rusage(pid, 2, ctypes.byref(info)):
        raise RuntimeError(f"Lost measurement process {pid}")
    return [round(info[i] / 1048576, 2) for i in (8, 9)]


def measure(work, home, env, mode, step, batches, output):
    args = json.dumps({"mode": mode, "step": step, "batches": batches})
    script = (HERE / "common.js.in").read_text() + (HERE / "navigation.js.in").read_text()
    (home / "run.js").write_text(replace_once(script, '"PROBE_OPTIONS"', args))
    old = webkit()
    ids = []
    keys = ["stage", "n", "dom", "decoded", "median_ms", "sampled", "finalized", "reused"]
    metrics = [f"{proc}_{key}" for proc in ("web", "gpu", "host") for key in ("rss", "footprint")]
    start = time.monotonic()
    with (
        sp.Popen([work / BINARY], env=env, stdout=sp.PIPE, bufsize=0) as app,
        selectors.DefaultSelector() as sel,
    ):
        try:
            sel.register(app.stdout, selectors.EVENT_READ)
            writer = csv.writer(output)
            writer.writerow([*keys, "time_s", "thumbs", *metrics, "mode"])
            while True:
                if not sel.select(120):
                    raise TimeoutError("No new samples for two minutes")
                line = app.stdout.readline()
                if not line:
                    raise RuntimeError("Test host exited unexpectedly")
                if not line.startswith(b"TRACE "):
                    continue
                event = json.loads(line[6:])
                data = event["data"]
                if data["stage"] == "error":
                    raise RuntimeError(data)
                if data["stage"] == "done":
                    if data["n"] != step * batches:
                        raise RuntimeError("Incomplete run")
                    return
                if not ids:
                    new = {pid: cmd for pid, cmd in webkit().items() if pid not in old}
                    for suffix in (".WebContent", ".GPU"):
                        (pid,) = [pid for pid, cmd in new.items() if cmd.endswith(suffix)]
                        ids.append(pid)
                    ids.append(app.pid)
                sizes = [value for pid in ids for value in memory(pid)]
                writer.writerow(
                    [
                        *(data.get(key) for key in keys),
                        round(time.monotonic() - start, 3),
                        event["thumbs"],
                        *sizes,
                        mode,
                    ]
                )
                output.flush()
        finally:
            app.terminate()
            try:
                app.wait(timeout=8)
            except sp.TimeoutExpired:
                app.kill()
                app.wait()


if __name__ == "__main__":
    import sys

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "mode", choices=["library", "switch", "interface", "projects", "categories"]
    )
    parser.add_argument("--step", type=int)
    parser.add_argument("--batches", type=int, default=4)
    args = parser.parse_args()
    default_step = {"projects": 1000, "switch": 10}.get(args.mode, 100)
    step = default_step if args.step is None else args.step
    if step < 1 or args.batches < 1:
        parser.error("Positive step and batch sizes required")
    # Use the canonical macOS path for the signed test bundle and its WebKit helpers.
    with tempfile.TemporaryDirectory(dir="/private/tmp") as folder:
        work = Path(folder)
        prepare(work)
        home = work / "home"
        home.mkdir()
        measure(work, home, seed(work, home), args.mode, step, args.batches, sys.stdout)
