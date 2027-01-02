"""Check settled samples from run.py on the 10,000-card fixture."""

import csv
import sys


def check(path):
    with open(path, newline="") as file:
        rows = list(csv.DictReader(file))
    settled = [row for row in rows if row["stage"] == "idle7"]
    if len(settled) < 4 or rows[-1]["stage"] != "evicted":
        raise ValueError("Need at least four complete batches")
    for key in ("web_footprint", "host_footprint"):
        first, *_, last = [float(row[key]) for row in settled]
        if last - first > 32:
            raise ValueError(f"{key} grew by {last - first:.1f} MiB after warmup")
    if len({row["dom"] for row in settled}) != 1:
        raise ValueError("DOM node count changed")
    # Returning to the same catalog should preserve the original row.
    if settled[-1]["mode"] in {"projects", "library", "interface"} and any(
        row["reused"] != "True" for row in settled
    ):
        raise ValueError("Catalog row recreated during navigation")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Pass one or more measurement CSV files")
    for path in sys.argv[1:]:
        check(path)
