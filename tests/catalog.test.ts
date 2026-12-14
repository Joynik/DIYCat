import { expect, test } from "bun:test";

import { bins, demo, matches } from "../src/catalog";

test("the demo uses unique IDs and known storage locations", () => {
    expect(new Set(demo.map((p) => p.id)).size).toBe(demo.length);
    for (const part of demo) {
        expect(bins).toContain(part.location);
    }
});

test("search matches a model or location regardless of case", () => {
    expect(demo.filter((p) => matches(p, " bme280 ", [], false))).toEqual([demo[1]]);
    expect(demo.filter((p) => matches(p, "a-03", [], false))).toEqual([demo[0]]);
});

test("activity, stock, status and category are independent filters", () => {
    const filters = ["Sensors", "Standard", "Active", "Low stock"];
    expect(demo.filter((p) => matches(p, "", filters, false))).toEqual([demo[6]]);
    expect(matches(demo[8], "", ["", "Archived", "Inactive", "Out of stock"], false)).toBe(true);
    expect(matches(demo[8], "", ["", "", "", "Low stock"], false)).toBe(false);
});

test("favorites do not bypass the search term", () => {
    const p = { ...demo[0], favorite: true };
    expect(matches(p, "ESP32", [], true)).toBe(true);
    expect(matches(p, "BME280", [], true)).toBe(false);
    expect(matches(demo[0], "", [], true)).toBe(false);
});
