import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { emptyEntry, emptyLine } from "../src/ledger";
import { removedNotice, reverseMove, savedNotice } from "../src/notices";
import { reviewRemoval } from "../src/removal";

const ru = (_: string, text: string) => text;
test("only the first transition to a receipt reports stock added", () => {
    const order = {
        ...emptyEntry("purchase"),
        id: 2,
        number: "UA-42",
        status: "received",
        lines: [
            { ...emptyLine, quantity: 3 },
            { ...emptyLine, quantity: 4 },
        ],
    };
    expect(savedNotice(order, [], ru)).toBe("Заказ UA-42 получен · +7 шт.");
    expect(savedNotice(order, [order], ru)).toBe("Заказ сохранён");
});
test("undo uses the original sibling order and the current revisions", () => {
    const root = { ...emptyEntry("category"), name: "Root", id: 1, revision: 1 };
    const child = { ...root, id: 2, name: "Z", parent: 1, categoryOrder: 1 };
    const sibling = { ...child, id: 3, name: "A", categoryOrder: 2 };
    const move = reverseMove(
        child,
        [root, sibling, child],
        [root, sibling, { ...child, parent: null, revision: 2 }],
    );
    expect(move.parent).toBe(1);
    expect(move.siblings).toEqual([2, 3]);
    expect(move.revisions).toContainEqual([2, 2]);
});
test("undoing a write-off reports the sum of all returned quantities", () => {
    const expense = {
        ...emptyEntry("expense"),
        id: 10,
        lines: [{ ...emptyLine, component: 2, quantity: 4 }],
    };
    const review = reviewRemoval(expense, [], [{ ...blank, id: 2, stock: 6 }]);
    expect(removedNotice(review, [], ru)).toBe("Возвращено на склад · 4 шт.");
});
