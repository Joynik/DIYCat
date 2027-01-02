// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import * as React from "react";

import { Details } from "../../src/Details";
import { reviewRemoval } from "../../src/removal";
import { RemovalDialog } from "../../src/RemovalDialog";
import { board, cleanup, click, entry, find, line, mount } from "./workspace";
afterEach(cleanup);
const t = (en: string) => en;
test("deleting a receipt is blocked when reversal would overdraw stock", async () => {
    const order = entry("purchase", 1, "Received", {
        status: "received",
        lines: [{ ...line, quantity: 5 }],
    });
    const actions: string[] = [];
    const props = {
        t,
        review: reviewRemoval(order, [order], [board]),
        busy: false,
        confirm: () => actions.push("confirmed"),
        cancel: () => actions.push("closed"),
    };
    await mount(<RemovalDialog {...props} />);
    expect(find("[role=dialog]").textContent).toContain("Cannot delete");
    expect([...document.querySelectorAll("button")].some((b) => b.textContent === "Delete")).toBe(
        false,
    );
    await click("Close");
    expect(actions).toEqual(["closed"]);
});
test("expense reversal shows the resulting balance before confirmation", async () => {
    const expense = entry("expense", 1, "Assembly", { lines: [line] });
    const actions: string[] = [];
    const props = {
        t,
        review: reviewRemoval(expense, [expense], [board]),
        busy: false,
        confirm: () => actions.push("confirmed"),
        cancel: () => actions.push("closed"),
    };
    await mount(<RemovalDialog {...props} />);
    expect(find("[role=dialog]").textContent).toContain("4 → 6");
    expect(actions).toHaveLength(0);
    await click("Return to stock");
    expect(actions).toEqual(["confirmed"]);
});
test("component preview shows the article and hands off to editing", async () => {
    const edits: number[] = [];
    const props = { part: board, t, entries: [], edit: () => edits.push(board.id) };
    await mount(<Details {...props} />);
    await click("View details · Board");
    expect(find("[role=dialog]").textContent).toContain("BC12");
    await click("Edit");
    expect(edits).toEqual([11]);
});

test("enlarging a second photo opens its original and leaves the card underneath", async () => {
    const photos = ["data:image/svg+xml,<svg/>", "data:image/svg+xml,<svg width='2'/>"];
    const props = { part: { ...board, photos }, entries: [], t };
    await mount(<Details {...props} />);
    await click("View details · Board");
    await click(find('img[alt="Board 2"]'));
    await click("Enlarge photo");
    const dialogs = document.querySelectorAll("[role=dialog]");
    expect(dialogs).toHaveLength(2);
    expect(dialogs[1].querySelector("img")?.getAttribute("src")).toBe(photos[1]);
});
