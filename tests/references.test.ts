import { expect, test } from "bun:test";

import { emptyEntry, parseList, reference } from "../src/ledger";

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
