import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { emptyEntry, emptyLine } from "../src/ledger";
import { removeDemo, reviewRemoval } from "../src/removal";

const card = { ...blank, id: 3, stock: 5 };
const order = {
    ...emptyEntry("purchase"),
    id: 3,
    status: "received",
    lines: [
        { ...emptyLine, component: 3, quantity: 2 },
        { ...emptyLine, component: 3, quantity: 3 },
    ],
};
test("preview groups duplicate items and rejects a negative balance", () => {
    const review = reviewRemoval(order, [order], [card]);
    expect(review.stock).toEqual([{ id: 3, name: "", before: 5, after: 0 }]);
    expect(removeDemo(review, [order], [card]).parts[0].stock).toBe(0);
    expect(reviewRemoval(order, [order], [{ ...card, stock: 4 }]).blocked).toBe(true);
    expect(reviewRemoval({ ...order, status: "ordered" }, [order], [card]).stock).toEqual([]);
});
test("linked components cannot be deleted and notes are independent", () => {
    const note = { ...emptyEntry("note"), id: 4 };
    const linked = reviewRemoval(card, [order, note], [card]);
    expect(linked.blocked).toBe(true);
    expect(linked.linked).toEqual([order]);
    expect(() => removeDemo(linked, [order, note], [card])).toThrow();
    expect(removeDemo(reviewRemoval(note, [order, note], [card]), [order, note], [card])).toEqual({
        parts: [card],
        entries: [order],
    });
});

test("undo previews the expense snapshot and keeps the project and receipt", () => {
    const project = {
        ...emptyEntry("project"),
        id: 7,
        lines: [{ ...emptyLine, component: 3, quantity: 9 }],
    };
    const expense = {
        ...emptyEntry("expense"),
        id: 8,
        project: 7,
        lines: [{ ...emptyLine, component: 3, quantity: 2 }],
    };
    const entries = [project, order, expense];
    const review = reviewRemoval(expense, entries, [card]);
    expect(review.stock).toEqual([{ id: 3, name: "", before: 5, after: 7 }]);
    const result = removeDemo(review, entries, [card]);
    expect(result.entries).toEqual([project, order]);
    expect(result.parts[0].stock).toBe(7);
    expect(reviewRemoval(expense, entries, []).blocked).toBe(true);
    expect(reviewRemoval({ ...expense, lines: [] }, entries, [card]).blocked).toBe(true);
});
