// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import type { CategoryMove, Entry } from "../../src/ledger";
import { cleanup, click, control, entry, field, fill, find, interact, open } from "./workspace";

afterEach(cleanup);

test("overview opens the component matching an article on Enter", async () => {
    const { focused } = await open(0, [entry("project", 3, "Robot")]);
    await click("Find a component");
    await fill("[role=dialog] input", "LT3");
    expect(find("[role=dialog]").textContent).not.toContain("Board");
    await interact(() => {
        find("[role=dialog] input").dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
        );
    });
    expect(focused).toEqual([12]);
    expect(document.querySelector("[role=dialog]")).toBeNull();
});

test("a failed note save preserves both fields for retry", async () => {
    const attempts: Entry[][] = [];
    await open(6, [], { saveNotes: (notes) => Promise.resolve(attempts.push(notes) > 1) });
    await click("New note");
    expect(control("Save").hasAttribute("disabled")).toBe(true);
    await fill('[placeholder="Note title"]', "Scope");
    await fill("textarea", "1 MHz");
    await click("Save");
    expect(document.querySelector("textarea")?.value).toBe("1 MHz");
    await click("Save");
    expect(attempts[0]).toMatchObject([{ id: -1, name: "Scope", notes: "1 MHz" }]);
    expect(attempts[1]).toEqual(attempts[0]);
    expect(document.querySelector("textarea")).toBeNull();
});

test("filtering notes selects the intended deletion target", async () => {
    const { removed } = await open(6, [entry("note", 1, "Wiring"), entry("note", 2, "Timing")]);
    await fill('[placeholder="Search notes"]', "xyz");
    await click("Reset search");
    await click(/^Timing/);
    await click("Note actions");
    await click("Delete note");
    expect(removed.map((r) => r.id)).toEqual([2]);
});

test("pinning a selected note updates only the active library", async () => {
    const patches: unknown[] = [];
    await open(6, [entry("note", 1, "Wiring"), entry("note", 2, "Timing")], {
        pref: (p) => patches.push(p),
    });
    await click(/^Timing/);
    await click("Note actions");
    await click("Pin");
    expect(patches).toEqual([{ pinned: { "test:/synthetic": [2] } }]);
});

test("saving multiple drafts preserves creation order and omits unchanged notes", async () => {
    const batches: Entry[][] = [];
    await open(6, [entry("note", 1, "Existing")], {
        saveNotes: (notes) => {
            batches.push(notes);
            return Promise.resolve(true);
        },
    });
    await click("New note");
    await fill('[placeholder="Note title"]', "First");
    await click("New note");
    await fill('[placeholder="Note title"]', "Second");
    await click("Save all");
    expect(batches).toMatchObject([
        [
            { id: -1, name: "First" },
            { id: -1, name: "Second" },
        ],
    ]);
});

test("category expansion reveals descendants and collapse hides them", async () => {
    await open(
        2,
        [
            entry("category", 1, "Lab"),
            entry("category", 2, "Sensors", { parent: 1 }),
            entry("category", 3, "Temperature", { parent: 2 }),
        ],
        { uuid: "" },
    );
    expect(document.body.textContent).not.toContain("Temperature");
    await click("Expand all");
    expect(control("Edit · Temperature")).toBeDefined();
    await click("Collapse all");
    expect(document.body.textContent).not.toContain("Sensors");
});

test("saving reordered category fields respects both arrow boundaries", async () => {
    const { saved } = await open(2, [entry("category", 1, "Lab", { fields: ["Power"] })]);
    await click("Edit · Lab");
    await click("+ Add field");
    await fill(field("Field name"), "Capacity");
    await click("Add");
    expect(control("Move up · Power").hasAttribute("disabled")).toBe(true);
    await click("Move up · Capacity");
    expect(control("Move down · Power").hasAttribute("disabled")).toBe(true);
    await click("Save");
    expect(saved[0]?.fields).toEqual(["Capacity", "Power"]);
});

test("numeric category rule retains limits and required flag", async () => {
    const { saved } = await open(2, [entry("category", 1, "Lab")]);
    await click("Edit · Lab");
    await click("+ Add field");
    await fill(field("Field name"), "Voltage");
    await click(field("Field type"));
    await click("Number");
    await fill(field("Minimum"), "2");
    await fill(field("Maximum"), "12");
    await click("Required");
    await click("Add");
    await click("Save");
    expect(saved[0]?.rules.Voltage).toMatchObject({
        kind: "number",
        required: true,
        min: "2",
        max: "12",
    });
});

test("move excludes descendants and submits the new sibling order", async () => {
    const moves: CategoryMove[] = [];
    await open(
        2,
        [
            entry("category", 1, "Lab"),
            entry("category", 2, "Sensors", { parent: 1 }),
            entry("category", 3, "Parts"),
            entry("category", 4, "LEDs", { parent: 3 }),
        ],
        { moveCategory: (m) => moves.push(m) },
    );
    await click("Move category · Lab");
    await click(field("Destination"));
    expect(
        [...document.querySelectorAll("[role=option]")].map((n) => n.textContent).join(),
    ).not.toContain("Sensors");
    await click("Parts");
    await click("Move");
    expect(moves).toMatchObject([{ source: 1, parent: 3, siblings: [4, 1] }]);
});

test("inherited field metadata stays on the parent when a child is saved", async () => {
    const { saved } = await open(2, [
        entry("category", 1, "Lab", { fields: ["Voltage"] }),
        entry("category", 2, "Meters", { parent: 1 }),
    ]);
    await click("Edit · Meters");
    await click("Lab");
    expect(find("[role=dialog]").textContent).toContain("Voltage");
    await click("Close");
    await click("Save");
    expect(saved).toMatchObject([{ id: 2, parent: 1, fields: [] }]);
});

test("editing a search result without clicking the row saves only the visible note", async () => {
    const batches: Entry[][] = [];
    await open(
        6,
        [entry("note", 1, "First"), entry("note", 2, "Target", { notes: "Calibration" })],
        {
            saveNotes: (notes) => {
                batches.push(notes);
                return Promise.resolve(true);
            },
        },
    );
    await fill('[placeholder="Search notes"]', "Calibration");
    await click("Edit");
    expect(field("Name").value).toBe("Target");
    await fill(field("Note text"), "Recalibrated");
    await click("Save");
    expect(batches).toMatchObject([[{ id: 2, name: "Target", notes: "Recalibrated" }]]);
});

test("a new category retains automatic and manual slug modes across field editing", async () => {
    const { saved } = await open(2, [entry("category", 1, "Lab")]);
    await click("Create category");
    await fill(field("Name"), "First");
    await click("+ Add field");
    await click(find(".fieldConfig button"));
    await fill(field("Name"), "Second");
    expect(field("Slug").value).toBe("second");
    await click("Edit slug");
    await fill(field("Slug"), "custom");
    await click("+ Add field");
    await click(find(".fieldConfig button"));
    await fill(field("Name"), "Third");
    await click("Save");
    expect(saved[0]).toMatchObject({ name: "Third", slug: "custom" });
});

test("category folding is scoped to the active folder of a restored library", async () => {
    const patches: unknown[] = [];
    await open(2, [entry("category", 1, "Lab"), entry("category", 2, "Probes", { parent: 1 })], {
        pref: (p) => patches.push(p),
    });
    await click("Collapse all");
    expect(patches).toEqual([{ folded: { "test:/synthetic": [1] } }]);
});
