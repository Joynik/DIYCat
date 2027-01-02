// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import * as React from "react";

import type { Part } from "../../src/catalog";
import { Catalog, useCatalog } from "../../src/ComponentBrowser";
import { Editor } from "../../src/Editor";
import { categoryPaths, type Entry } from "../../src/ledger";
import { Organizers } from "../../src/Organizer";
import { plain } from "../../src/specs";
import { loadPreferences } from "../../src/storage";
import { board, cleanup, click, control, entry, field, fill, mount } from "./workspace";

afterEach(cleanup);
const t = (en: string) => en;
const noop = () => {};
async function catalog() {
    const edited: (Part | null)[] = [];
    const entries = [entry("category", 1, "Lab")];
    const parts = [
        board,
        { ...board, id: 12, name: "Sensor", article: "ST12", stock: 0, favorite: true },
        { ...board, id: 13, name: "Relay", article: "R77", stock: 15 },
    ];
    const paths = categoryPaths(entries);
    const initial = await loadPreferences();
    const props = {
        t,
        title: "Components",
        parts,
        entries,
        paths,
        rules: new Map(),
        connected: "test",
        choices: [[{ label: "Lab", value: "Lab" }], [], [], []],
        edit: (p: Part | null) => edited.push(p),
        persist: async () => {},
        askRemoval: noop,
        newPart: noop,
        openProducts: noop,
        openCardCsv: noop,
    };
    function Browser() {
        const [prefs, set] = React.useState(initial);
        const pref = React.useCallback(
            (patch: Partial<typeof initial>) => set((old) => ({ ...old, ...patch })),
            [],
        );
        const browse = useCatalog(parts, paths, true);
        return <Catalog {...props} prefs={prefs} pref={pref} browse={browse} />;
    }
    await mount(<Browser />);
    return edited;
}
test("stock tabs retarget editing in the grid and table", async () => {
    const edited = await catalog();
    await click(/^Low/);
    await click("Grid");
    expect(control("Grid")).toHaveProperty("control.checked", true);
    await click("Edit component");
    await click(/^Out of stock/);
    await click("Table");
    await click("Edit component");
    await click(/^In stock/);
    await click("Edit component");
    expect(edited.map((p) => p?.id)).toEqual([11, 12, 13]);
});
test("clearing an empty favorite search restores access to a component copy without stock", async () => {
    const edited = await catalog();
    await click("Favorites");
    await fill('[aria-label="Name, model or location"]', "BC12");
    expect(document.body.textContent).toContain("No matches");
    await click("Clear filters");
    await fill('[aria-label="Name, model or location"]', "BC12");
    await click("Duplicate component");
    expect(edited).toMatchObject([{ id: -1, name: "Board", stock: 0, revision: 0 }]);
    expect(board.stock).toBe(4);
});
test("organizer assigns the selected bin and preserves other locations", async () => {
    const saved: Entry[] = [];
    const record = entry("reference", 12, "organizers", {
        organizers: [{ name: "Rack", rows: 1, columns: 2, bins: ["A-01", ""] }],
    });
    const props = {
        entries: [record],
        parts: [board],
        save: (e: Entry) => {
            saved.push(e);
            return Promise.resolve(true);
        },
        editing: noop,
        disabled: false,
        t,
    };
    await mount(<Organizers {...props} />);
    await click(/^Organizers/);
    await click("Edit · Rack");
    await click(/Bin 02/);
    await fill(field("Storage location · 02"), "B-02");
    await click("Save");
    expect(saved).toMatchObject([
        { id: 12, revision: 1, organizers: [{ name: "Rack", bins: ["A-01", "B-02"] }] },
    ]);
});
test("required specification blocks saving without losing changes from other tabs", async () => {
    const saved: { part: Part; stay: boolean }[] = [];
    const entries = [entry("category", 1, "Lab", { fields: ["Voltage"] })];
    const props = {
        paths: categoryPaths(entries),
        parts: [board],
        entries,
        demoMode: false,
        part: board,
        categories: [{ value: "Lab", label: "Lab" }],
        fields: { Lab: ["Voltage"] },
        rules: new Map([["Lab", { Voltage: { ...plain, required: true } }]]),
        t,
        save: (part: Part, stay: boolean) => saved.push({ part, stay }),
        openCsv: noop,
        cancel: noop,
    };
    await mount(<Editor {...props} />);
    await fill(field("Name"), "  Meter  ");
    await click("Notes");
    await fill(field("Notes"), "Calibrate");
    await click("Save changes");
    expect(saved).toHaveLength(0);
    await fill(field("Voltage"), "5V");
    await click("Save and continue");
    expect(saved).toMatchObject([
        {
            part: { id: 11, name: "Meter", notes: "Calibrate", values: { Voltage: "5V" } },
            stay: true,
        },
    ]);
});

test("a shared article needs confirmation and cancelling keeps the draft", async () => {
    const saved: { part: Part; stay: boolean }[] = [];
    const entries = [entry("category", 1, "Lab")];
    const other = { ...board, id: 12, name: "Sensor", article: "ST12" };
    const props = {
        paths: categoryPaths(entries),
        parts: [board, other],
        entries,
        demoMode: false,
        part: board,
        categories: [{ value: "Lab", label: "Lab" }],
        fields: { Lab: [] },
        rules: new Map(),
        t,
        save: (part: Part, stay: boolean) => saved.push({ part, stay }),
        openCsv: noop,
        cancel: noop,
    };
    await mount(<Editor {...props} />);
    await fill(field("Article"), " st12 ");
    await click("Save changes");
    expect(saved).toHaveLength(0);
    expect(document.body.textContent).toContain("Sensor");
    await click("Keep editing");
    expect(field("Article").value).toBe(" st12 ");
    await click("Save and continue");
    await click("Use this article");
    expect(saved).toMatchObject([{ part: { id: 11, article: "st12" }, stay: true }]);
    await fill(field("Article"), "BC12");
    await click("Save changes");
    expect(saved).toHaveLength(2);
});
