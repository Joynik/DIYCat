import { expect, test } from "bun:test";

import { frame, fullFrame, reorderFrames, validFiles } from "../src/cardAssets";
import { blank, duplicatePart } from "../src/catalog";
import { changes } from "../src/history";

test("moving a cover, attaching another photo and removing one preserve each crop", () => {
    const crop = { ...fullFrame, left: 20, right: 60 };
    expect(frame(fullFrame)).toBeNull();
    const moved = reorderFrames(["first", "second"], [null, crop], ["second", "new", "first"]);
    expect(moved.crops).toEqual([crop, null, null]);
    expect(reorderFrames(moved.photos, moved.crops, ["new", "first"]).crops).toEqual([null, null]);
    expect(frame(crop)).toEqual(crop);
});
test("attachment limits, formats and unique display names apply across a batch", () => {
    const sheet = { name: "radio.PDF", size: 16 * 1024 * 1024 };
    const text = { name: "file.txt", size: 1 };
    expect(validFiles([sheet])).toBe(true);
    expect(validFiles([sheet, text])).toBe(false);
    expect(validFiles([text, { ...text, name: "FILE.TXT" }])).toBe(false);
    expect(validFiles([{ ...text, name: "../file.txt" }])).toBe(false);
    expect(validFiles([{ ...text, name: "file.app" }])).toBe(false);
    expect(
        validFiles(Array.from({ length: 17 }, (_, i) => ({ ...text, name: i + ".kicad_sch" }))),
    ).toBe(false);
});
test("a duplicate clears document links and photo coordinates", () => {
    const copy = duplicatePart({
        ...blank,
        photos: ["a"],
        crops: [fullFrame],
        documents: [{ key: "stored", name: "a.txt", size: 1 }],
    });
    expect(copy.documents).toEqual([]);
    expect(copy.crops).toEqual([]);
    expect(copy.photos).toEqual([]);
});
test("history shows individual changed specifications and replaced files, excludes computed stock", () => {
    const old = {
        ...blank,
        stock: 5,
        values: { Power: "5" },
        units: { Power: "V" },
        photos: ["key1"],
        documents: [{ key: "stored", name: "file.txt", size: 1 }],
    };
    const now = {
        ...old,
        stock: 2,
        revision: 3,
        units: { Power: "mV" },
        photos: ["key2"],
        documents: [{ ...old.documents[0], key: "new" }],
    };
    const diff = changes(now, old, (en) => en);
    expect(diff.map((item) => item.name)).toEqual(["Photos", "Documents", "Power"]);
    expect(diff.at(-1)?.before).toBe("5 V");
    expect(diff.at(-1)?.after).toBe("5 mV");
    expect(JSON.stringify(diff)).not.toContain("key2");
});

test("history includes units without values and ignores inherited object keys", () => {
    const before = { ...blank, units: { Voltage: "V" } };
    const after = { ...blank, units: { Voltage: "mV" }, values: { constructor: "chip" } };
    expect(changes(after, before, (en) => en)).toEqual([
        { id: "spec-constructor", name: "constructor", before: "", after: "chip" },
        { id: "spec-Voltage", name: "Voltage", before: "V", after: "mV" },
    ]);
});

test("a crop on the second photograph keeps its ordinal and bounds in card history", () => {
    const before = {
        ...blank,
        active: true,
        photos: ["hidden-file-a", "hidden-file-b"],
        crops: [null, null],
    };
    const after = {
        ...before,
        active: false,
        crops: [null, { left: 10, right: 90, top: 15, bottom: 70 }],
    };
    const diff = changes(after, before, (en) => en);
    expect(diff).toEqual([
        { id: "active", name: "Active", before: "Yes", after: "No" },
        { id: "crops", name: "Crop", before: "", after: "2 · 10–90% × 15–70%" },
    ]);
    expect(changes(before, after, (en) => en).find((v) => v.id === "crops")?.after).toBe("");
});

test("attachment names are limited by UTF-8 bytes and empty files cannot join an otherwise valid batch", () => {
    const edge = { name: "я".repeat(118) + ".pdf", size: 1 };
    expect(validFiles([edge])).toBe(true);
    expect(validFiles([{ ...edge, name: "a" + edge.name }])).toBe(false);
    expect(validFiles([edge, { name: "notes.txt", size: 0 }])).toBe(false);
});
