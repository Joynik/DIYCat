import { expect, test } from "bun:test";

import { blank, matches, sortCards } from "../src/catalog";
import { demoEntry } from "../src/demoEntry";
import {
    applyMovement,
    categoryLabel,
    categoryPaths,
    emptyEntry,
    emptyLine,
    journalDefaults,
    journalRows,
    localFields,
    moveNote,
    overview,
    planCategoryMove,
    projectStock,
    total,
} from "../src/ledger";
test("an edited purchase replaces its previous effect", () => {
    const parts = [{ ...blank, id: 3 }];
    const purchase = {
        ...emptyEntry("purchase"),
        lines: [{ ...emptyLine, component: 3, quantity: 5 }],
    };
    expect(applyMovement(parts, undefined, purchase)[0].stock).toBe(0);
    const receipt = { ...purchase, status: "received" };
    const stock = applyMovement(parts, purchase, receipt);
    expect(stock[0].stock).toBe(5);
    expect(applyMovement(stock, receipt, receipt)[0].stock).toBe(5);
    expect(applyMovement(stock, receipt, purchase)[0].stock).toBe(0);
});
test("a plan and a posted expense affect stock differently", () => {
    const plan = { ...emptyEntry("project"), lines: [{ ...emptyLine, component: 1, quantity: 2 }] };
    const parts = [{ ...blank, id: 1, stock: 5 }];
    expect(applyMovement(parts, undefined, plan)[0].stock).toBe(5);
    expect(applyMovement(parts, undefined, { ...plan, kind: "expense" })[0].stock).toBe(3);
});
test("historical value uses the stored unit price and rate", () => {
    expect(
        total({
            ...emptyEntry("purchase"),
            lines: [{ ...emptyLine, quantity: 2, amount: 500, rate: 400000, currency: "USD" }],
        }),
    ).toBe(400);
});
test("revaluation preserves the original price", () => {
    const purchase = {
        ...emptyEntry("purchase"),
        lines: [{ ...emptyLine, currency: "USD", amount: 150, rate: 400000 }],
    };
    expect(total(purchase, { USD: 420000 })).toBe(63);
    expect(total(purchase)).toBe(60);
});
test("category definitions belong only to the active library", () => {
    expect(localFields([], [])).toEqual({});
    const entry = { ...emptyEntry("category"), name: "Local", fields: ["Voltage"] };
    const card = { ...blank, category: "Local", values: { Temperature: "25" } };
    expect(localFields([entry], [card])).toEqual({ Local: ["Voltage", "Temperature"] });
    expect(localFields([], [])).toEqual({});
});

test("parent filters include nested parts and fields follow the full path", () => {
    const root = { ...emptyEntry("category"), name: "Root", id: 1, fields: ["A"] };
    const child = { ...root, name: "Nested", id: 2, parent: 1, fields: ["B"] };
    const leaf = { ...child, name: "Leaf", id: 3, parent: 2, fields: ["A", "C"] };
    const rows = [leaf, root, child];
    expect(localFields(rows, []).Leaf).toEqual(["A", "B", "C"]);
    const path = categoryPaths(rows).get("Leaf");
    expect(categoryLabel(path)).toBe("Root › Nested › Leaf");
    expect(matches({ ...blank, category: "Leaf" }, "", ["Root"], false, path)).toBe(true);
    expect(matches({ ...blank, category: "Leaf" }, "", ["Other"], false, path)).toBe(false);
});

test("order totals count positions across pages and filters preserve source order", () => {
    const rows = Array.from({ length: 27 }, (_, id) => ({
        ...emptyEntry("purchase"),
        id,
        group: id ? "Shop" : "Other",
        status: id ? "received" : "ordered",
        number: String(id),
        lines: [{ ...emptyLine, quantity: 8 }],
    }));
    const q = { ...journalDefaults("purchase"), group: "Shop", stage: "received", page: 2 };
    const result = journalRows(rows, new Map(), q);
    expect(result.positions).toBe(26);
    expect(result.counts.get("received")).toBe(26);
    expect(result.visible.map((e) => e.id)).toEqual([1]);
    expect(
        journalRows(rows, new Map(), { ...q, page: 1, sort: "number", desc: false }).visible[1].id,
    ).toBe(2);
    expect(rows[0].id).toBe(0);
    expect(journalRows(rows, new Map(), { ...q, group: "Other" }).total).toBe(0);
});
test("expenses follow project IDs and sort by date then newest ID", () => {
    const rows = Array.from([1, 2, 3], (id) => ({
        ...emptyEntry("expense"),
        id,
        project: id === 2 ? 2 : 1,
        date: id === 3 ? "2020-01-01" : "2021-01-01",
    }));
    const projects = new Map([
        [1, "B"],
        [2, "A"],
    ]);
    const q = journalDefaults("expense");
    expect(journalRows(rows, projects, q).visible.map((e) => e.id)).toEqual([2, 1, 3]);
    expect(
        journalRows(rows, projects, { ...q, project: "1", page: 5 }).visible.map((e) => e.id),
    ).toEqual([1, 3]);
    expect(journalRows(rows, projects, { ...q, sort: "project" }).visible.map((e) => e.id)).toEqual(
        [3, 1, 2],
    );
});

test("project search combines name or notes with exact group and status before paging", () => {
    const rows = Array.from({ length: 30 }, (_, id) => ({
        ...emptyEntry("project"),
        id,
        name: "Board " + id,
        notes: id % 2 ? "Плата" : "",
        group: id === 1 ? "Lab B" : "Lab",
        status: id === 3 ? "done" : "idea",
    }));
    const query = journalDefaults("project");
    const find = (q: Partial<typeof query>) => journalRows(rows, new Map(), { ...query, ...q });
    expect(find({ search: "  boARD  " }).visible[2].name).toBe("Board 2");
    expect(find({ search: "BOARD", page: 2 }).visible.length).toBe(5);
    const result = find({ search: "  ПЛАТА ", group: "Lab", stage: "idea" });
    expect(result.total).toBe(13);
    expect(result.counts.get("idea")).toBe(13);
    expect(find({ search: "Lab" }).total).toBe(0);
    expect(find({ search: "  ", group: "Lab B" }).total).toBe(1);
});

test("note drops use the target edge and leave source rows intact", () => {
    const rows = Array.from([1, 2, 3], (id) => ({ ...emptyEntry("note"), id }));
    expect(moveNote(rows, 1, 3).map((e) => e.id)).toEqual([2, 3, 1]);
    expect(moveNote(rows, 3, 0).map((e) => e.id)).toEqual([3, 1, 2]);
    expect(moveNote(rows, 2, 2)).toBe(rows);
    expect(moveNote(rows, 7, 0)).toBe(rows);
    expect(rows.map((e) => e.id)).toEqual([1, 2, 3]);
});

test("activity is independent of project stage and group", () => {
    const active = { ...emptyEntry("project"), id: 1, name: "A", group: "Bench" };
    const inactive = { ...active, id: 2, name: "B", inactive: true };
    const q = journalDefaults("project");
    const rows = [inactive, active];
    expect(
        journalRows(rows, new Map(), { ...q, group: "Bench", stage: "idea", activity: "inactive" })
            .visible,
    ).toEqual([inactive]);
    expect(journalRows(rows, new Map(), { ...q, activity: "active" }).visible).toEqual([active]);
    expect(journalRows(rows, new Map(), { ...q, sort: "activity", desc: true }).visible).toEqual([
        active,
        inactive,
    ]);
    expect(journalRows(rows, new Map(), q).total).toBe(2);
});
test("category filters preserve tree order and match names only", () => {
    const first = { ...emptyEntry("category"), id: 1, name: "Lab", inactive: true };
    const second = { ...first, id: 2, name: "LAB Tools" };
    const other = { ...first, id: 3, name: "Test", notes: "Lab" };
    const rows = [first, second, other, { ...second, id: 4, inactive: false }];
    const result = journalRows(rows, new Map(), {
        ...journalDefaults("category"),
        search: " lab ",
        activity: "inactive",
    });
    expect(result.visible).toEqual([first, second]);
});

const category = (id: number, name: string, parent: number | null, categoryOrder: number) => ({
    ...emptyEntry("category"),
    id,
    name,
    parent,
    categoryOrder,
});
test("category moves use all siblings and never target descendants", () => {
    const rows = [
        category(1, "A", null, 2),
        category(2, "B", null, 1),
        category(3, "Leaf", 1, 0),
        category(4, "Other", 2, 0),
    ];
    expect(Array.from(categoryPaths(rows).keys())).toEqual(["B", "Other", "A", "Leaf"]);
    expect(planCategoryMove(rows, 1, 3, "inside")).toBeNull();
    expect(planCategoryMove(rows, 3, 1, "before")?.siblings).toEqual([2, 3, 1]);
    expect(planCategoryMove(rows, 3, 4, "after")?.parent).toBe(2);
    expect(planCategoryMove(rows, 1, 2, "inside")?.siblings).toEqual([4, 1]);
    expect(planCategoryMove(rows, 4, null, "inside")?.siblings).toEqual([2, 1, 4]);
});

test("overview shows the four latest pending orders and excludes inactive projects", () => {
    const rows = Array.from({ length: 8 }, (_, id) => ({
        ...emptyEntry("purchase"),
        id,
        status: id === 7 ? "received" : "waiting",
    }));
    const result = overview([
        ...rows,
        { ...emptyEntry("project"), status: "in_progress" },
        { ...emptyEntry("project"), status: "planned", inactive: true },
    ]);
    expect(result.working).toHaveLength(1);
    expect(result.pending).toBe(7);
    expect(result.recent.map((e) => e.id)).toEqual([6, 5, 4, 3]);
    expect(result.planned).toHaveLength(0);
});
test("component ordering and selectable page sizes", () => {
    const cards = [
        { ...blank, name: "C10", stock: 10 },
        { ...blank, name: "C2", stock: 2 },
    ];
    expect(sortCards(cards, "name", false)[0].name).toBe("C2");
    expect(sortCards(cards, "stock", true)[0].stock).toBe(10);
    const rows = Array.from({ length: 101 }, (_, id) => ({ ...emptyEntry("purchase"), id }));
    for (const size of [20, 25, 50, 100]) {
        expect(
            journalRows(rows, new Map(), { ...journalDefaults("purchase"), size }).visible.length,
        ).toBe(size);
    }
});

test("custom receipts affect past orders, new orders and pending counts", () => {
    const card = { ...blank, id: 2, stock: 1 };
    const row = {
        ...emptyEntry("purchase"),
        status: "Arrived",
        lines: [{ ...emptyLine, component: 2, quantity: 3 }],
    };
    const next = {
        ...emptyEntry("reference"),
        name: "purchases",
        fields: ["Arrived"],
        receipts: ["Arrived"],
    };
    expect(applyMovement([card], undefined, next, [row])[0].stock).toBe(4);
    expect(applyMovement([card], undefined, row, [next])[0].stock).toBe(4);
    expect(overview([next, row]).pending).toBe(0);
    expect(applyMovement([card], next, { ...next, receipts: [] }, [next, row])[0].stock).toBe(-2);
});

test("actual UAH unit cost is independent from the current quote", () => {
    const order = {
        ...emptyEntry("purchase"),
        lines: [
            { ...emptyLine, currency: "USD", amount: 1000, quantity: 2, paid: 41000, rate: 400000 },
        ],
    };
    expect(total(order)).toBe(820);
    expect(total(order, { USD: 420000 })).toBe(840);
    expect(total(order, {})).toBe(820);
});

test("equal category labels never merge branches or filters", () => {
    const root = { ...emptyEntry("category"), id: 1, name: "Root", fields: ["A"] };
    const other = { ...root, id: 2, name: "Other", fields: ["B"] };
    const first = { ...root, id: 3, name: "Same", parent: 1, fields: ["Size"] };
    const second = { ...first, id: 4, parent: 2, categoryKey: "Same [#4]" };
    const entries = [root, other, first, second];
    const path = categoryPaths(entries).get(second.categoryKey);
    expect(categoryLabel(path)).toBe("Other › Same");
    expect(localFields(entries, [])[second.categoryKey]).toEqual(["B", "Size"]);
    expect(localFields(entries, []).Same).toEqual(["A", "Size"]);
    const part = { ...blank, category: second.categoryKey };
    expect(matches(part, "", ["Same"], false, path)).toBe(false);
    expect(matches(part, "", ["Other"], false, path)).toBe(true);
});
test("project readiness aggregates repeated items before comparing stock", () => {
    const project = {
        ...emptyEntry("project"),
        lines: [
            { ...emptyLine, component: 7, quantity: 2 },
            { ...emptyLine, component: 7, quantity: 3 },
            { ...emptyLine, component: 9 },
        ],
    };
    const stock = new Map([
        [7, { ...blank, id: 7, stock: 4 }],
        [9, { ...blank, id: 9, stock: 1 }],
    ]);
    expect(projectStock(project, stock)).toEqual({
        ready: 1,
        count: 2,
        missing: [{ component: 7, quantity: 1 }],
    });
    expect(stock.get(7)?.stock).toBe(4);
});
test("overview totals include orders outside the preview and exclude receipts", () => {
    const pending = Array.from({ length: 6 }, (_, id) => ({
        ...emptyEntry("purchase"),
        id,
        lines: [{ ...emptyLine, quantity: 2, amount: 115 }],
    }));
    const result = overview([...pending, { ...pending[0], status: "received" }]);
    expect(result.pendingTotal).toBeCloseTo(13.8);
    expect(result.recent).toHaveLength(4);
});

test("demo category and inherited field renames affect only the edited branch", () => {
    const root = { ...emptyEntry("category"), id: 1, name: "Tools", fields: ["Power"] };
    const child = { ...root, id: 2, name: "Drills", parent: 1, fields: [] };
    const entries = [root, child];
    const part = { ...blank, category: "Tools", values: { Power: "500" }, units: { Power: "W" } };
    const other = { ...part, category: "Sensors" };
    const draft = {
        ...root,
        name: "Motors",
        fields: ["Rating"],
        fieldRenames: { Power: "Rating" },
    };
    const result = demoEntry(
        draft,
        root,
        entries,
        [part, { ...part, category: "Drills" }, other],
        ["Tools", "Drills"],
        categoryPaths(entries),
    );
    expect(result.parts.map((p) => p.category)).toEqual(["Motors", "Drills", "Sensors"]);
    for (const row of result.parts.slice(0, 2)) {
        expect(row.values).toEqual({ Rating: "500" });
        expect(row.units).toEqual({ Rating: "W" });
    }
    expect(result.parts[2]).toEqual(other);
    expect(result.saved.fieldRenames).toEqual({});
});
