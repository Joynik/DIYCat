import { expect, test } from "bun:test";

import { emptyEntry, parseList, reference, statusOptions } from "../src/ledger";

test("reference names keep their order and reject duplicates", () => {
    expect(parseList("  Z  \r\n\n A ")).toEqual(["Z", "A"]);
    expect(parseList("Група\nгрупа")).toBeNull();
    expect(parseList("X".repeat(121))).toBeNull();
});
test("an intentionally empty reference list replaces suggestions", () => {
    const entries = [{ ...emptyEntry("reference"), name: "ports" }];
    expect(reference(entries, "ports", ["SPI"])).toEqual([]);
    expect(reference(entries, "locations", ["A"])).toEqual(["A"]);
});

test("status defaults follow list order and older records keep their status", () => {
    const entries = [{ ...emptyEntry("reference"), name: "projects", fields: ["Review", "Ready"] }];
    expect(statusOptions(entries, "projects")[0]).toBe("Review");
    expect(statusOptions(entries, "projects", "idea")).toEqual(["Review", "Ready", "idea"]);
    expect(statusOptions(entries, "components")[0]).toBe("Standard");
    expect(entries[0].fields).toEqual(["Review", "Ready"]);
});
