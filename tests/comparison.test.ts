import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { emptyEntry, emptyLine, journalRows } from "../src/ledger";
import { invalidLines } from "../src/positions";
import { draftIndexes, purchaseDraftLines } from "../src/purchases";
import { inheritedSources } from "../src/specs";

test("sorted order edits target the original occurrence, including repeated components", () => {
    const part = { ...blank, id: 3 };
    const order = {
        ...emptyEntry("purchase"),
        lines: [8, 1, 5].map((quantity) =>
            Object.assign({}, emptyLine, { component: 3, quantity }),
        ),
    };
    expect(draftIndexes(order, [part], "quantity", false)).toEqual([1, 2, 0]);
    expect(draftIndexes(order, [part], "quantity", true)).toEqual([0, 2, 1]);
    expect(draftIndexes(order, [part], "", true)).toEqual([0, 1, 2]);
    expect(order.lines.map((l) => l.quantity)).toEqual([8, 1, 5]);
});
test("inherited detail points to the same first definition as the card", () => {
    const parent = { ...emptyEntry("category"), id: 1, fields: ["V"] };
    const child = { ...parent, id: 2, fields: ["V", "A"] };
    const fields = inheritedSources([parent, child]);
    expect(fields.map(({ key, owner }) => [key, owner.id])).toEqual([
        ["V", 1],
        ["A", 2],
    ]);
});
test("active project counts include other pages but exclude filtered projects", () => {
    const projects = [1, 2, 3, 4].map((id) =>
        Object.assign(emptyEntry("project"), {
            id,
            name: id === 4 ? "Other" : "LED",
            inactive: id === 3,
        }),
    );
    const q = {
        search: "LED",
        activity: "",
        project: "",
        group: "",
        stage: "",
        sort: "name",
        desc: false,
        page: 1,
        size: 1,
    };
    const result = journalRows(projects, new Map(), q);
    expect(result.visible).toHaveLength(1);
    expect(result.active).toBe(2);
});

test("purchase drafts separate repeated and missing IDs without changing the source", () => {
    const lines = ["first", "", "first", "last"].map((lineId) =>
        Object.assign({}, emptyLine, { lineId }),
    );
    const draft = purchaseDraftLines(lines);
    expect(new Set(draft.map((line) => line.lineId)).size).toBe(4);
    expect(draft.every((line) => line.lineId)).toBe(true);
    expect(draft[0].lineId).toBe("first");
    expect(draft[3].lineId).toBe("last");
    expect(lines.map((line) => line.lineId)).toEqual(["first", "", "first", "last"]);
});

test("only purchases need an exchange rate or an actual payment", () => {
    const row = { ...emptyLine, component: 1, currency: "", rate: 0, paid: null };
    expect(invalidLines("project", [row])).toBe(false);
    expect(invalidLines("expense", [row])).toBe(false);
    expect(invalidLines("expense", [])).toBe(true);
    expect(invalidLines("purchase", [row])).toBe(true);
    expect(invalidLines("purchase", [{ ...row, paid: 90 }])).toBe(false);
    expect(invalidLines("project", [{ ...row, quantity: 0 }])).toBe(true);
});

test("a missing component in a draft must not shift edit targets or drop lines while sorting", () => {
    const draft = {
        ...emptyEntry("purchase"),
        lines: [
            { ...emptyLine, component: 7, quantity: 4 },
            { ...emptyLine, component: 8, quantity: 3 },
            { ...emptyLine, component: 7, quantity: 1 },
        ],
    };
    const parts = [{ ...blank, id: 7 }];
    expect(draftIndexes(draft, parts, "quantity", false)).toEqual([0, 1, 2]);
    expect(draftIndexes(draft, [...parts, { ...blank, id: 8 }], "quantity", false)).toEqual([
        2, 1, 0,
    ]);
});
