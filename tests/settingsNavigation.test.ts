import { expect, test } from "bun:test";

import { layout } from "../src/navigation";

const catalog = { page: 1, journal: null, settings: null };

test("returning to the catalog resets settings to the interface tab", () => {
    const projects = layout(catalog, 3);
    const settings = layout(projects, 9);
    expect(settings).toEqual({ page: 9, journal: null, settings: "interface" });
    for (const tab of ["library", "backup", "lists", "status", "csv", "services", "about"]) {
        const selected = layout(settings, { tab });
        expect(selected.settings).toBe(tab);
        const back = layout(selected, 1);
        expect(back).toEqual({ ...catalog, settings: "interface" });
        expect(layout(back, 9)).toEqual(settings);
        expect(layout(back, "reset")).toEqual(catalog);
        expect(layout(back, 3)).toEqual(projects);
        expect(layout(back, 2).settings).toBeNull();
    }
});

test("CSV shortcuts open the CSV panel even when settings are already cached", () => {
    const cached = layout(layout(catalog, 9), 1);
    for (const from of [catalog, cached, layout(catalog, 2)]) {
        expect(layout(from, { tab: "csv" })).toEqual({ page: 9, journal: null, settings: "csv" });
    }
});
