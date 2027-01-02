// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import { cleanup, click, control, entry, field, fill, find, line, open } from "./workspace";

afterEach(cleanup);

const order = entry("purchase", 4, "Cart", {
    number: "ST-2",
    group: "Shop",
    lines: [line, { ...line, lineId: "l2", quantity: 3, amount: 200 }],
});

test("receipt combines duplicate lines and only submits after confirmation", async () => {
    const { saved } = await open(4, [order]);
    await click("Split view");
    await click("Receive order");
    expect(find("[role=dialog]").textContent).toContain("4 → 9");
    await click("Cancel");
    expect(saved).toHaveLength(0);
    await click("Receive order");
    await click("Receive");
    expect(saved).toMatchObject([{ id: 4, status: "received", lines: order.lines }]);
});

test("price comparison filters by component and resets", async () => {
    await open(4, [
        order,
        entry("purchase", 5, "Bulk", { group: "Market", lines: [{ ...line, component: 12 }] }),
    ]);
    await click(/^Items/);
    await click("Compare prices");
    expect(document.body.textContent).toContain("Total · 5 pcs");
    expect(find('button[data-best="true"]').textContent).toContain("1.00 ₴");
    await fill('[aria-label="Search items"]', "LED");
    expect(document.body.textContent).not.toContain("Board");
    expect(document.body.textContent).toContain("LED");
    await click("Filters");
    await click("Clear filters");
    expect(document.body.textContent).toContain("Board");
});

test("changing a unit price rejects excess decimals and isolates the second item", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    const price = field("Unit price");
    await fill(price, "3.456");
    expect(price.validity.valid).toBe(false);
    await fill(price, "3.45");
    await fill(field("Seller"), "Supplier");
    await click("Apply");
    await click("Save");
    expect(saved[0]?.lines).toMatchObject([{ amount: 345, seller: "Supplier" }, order.lines[1]]);
});

test("undoing item removal restores the original line and position", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    await click("Remove");
    await click("Undo removal");
    await click("Save");
    expect(saved[0]?.lines).toEqual(order.lines);
});

test("opening an item in split view edits its owning order", async () => {
    await open(4, [
        order,
        entry("purchase", 5, "Bulk", { group: "Market", lines: [{ ...line, component: 12 }] }),
    ]);
    await click(/^Items/);
    await click("Split view");
    await fill('[aria-label="Search items"]', "LED");
    await click("Open order");
    expect(field("Store").value).toBe("Market");
});

test("undo asks for the selected expense without saving a new one", async () => {
    const expense = entry("expense", 6, "Assembly", { lines: [line] });
    const { removed, saved } = await open(5, [expense]);
    await click("Undo expense · Assembly");
    expect(removed).toEqual([expense]);
    expect(saved).toHaveLength(0);
});

test("filtering on page two resets pagination without losing expenses", async () => {
    const rows = Array.from({ length: 26 }, (_, i) =>
        entry("expense", i + 1, "Assembly " + (100 + i), { lines: [line] }),
    );
    await open(5, rows);
    await click("2");
    expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
    await fill('[aria-label="Search expenses"]', "Assembly 11");
    expect(document.querySelectorAll("tbody tr")).toHaveLength(10);
    await click("Reset");
    await click(find('[aria-label="Rows per page"]'));
    await click("50");
    expect(document.querySelectorAll("tbody tr")).toHaveLength(26);
});

async function correctInvalidValue(label: string, bad: string, good: string) {
    await fill(field(label), bad);
    await click("Apply");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    await fill(field(label), good);
}
test("invalid price, rate and payment must be corrected before applying the item", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    await click(field("Currency"));
    await click("USD");
    await correctInvalidValue("Unit price", "3.456", "3.45");
    await correctInvalidValue("Rate in UAH", "40.12345", "40.1234");
    await correctInvalidValue("Paid per unit · UAH", "99.999", "99.99");
    await click("Apply");
    await click("Save");
    expect(saved[0]?.lines[0]).toMatchObject({ amount: 345, rate: 401234, paid: 9999 });
});
test("replacing a component carries its edited price to the new component", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    await fill(field("Unit price"), "3.45");
    await click("Replace component");
    await click(/LED/);
    await click("Save");
    expect(saved[0]?.lines[0]).toMatchObject({ component: 12, amount: 345 });
});
test("copying a draft uses its new price without mutating the cancelled original", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    await fill(field("Unit price"), "3.45");
    await click("Copy item");
    await click(
        [...document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find(
            (button) => button.textContent === "Cancel",
        )!,
    );
    await click("Save");
    expect(saved[0]?.lines.map((l) => l.amount)).toEqual([100, 345, 200]);
});

test("a refreshed order drops removed lines even with duplicate external line IDs", async () => {
    const { reload } = await open(4, [{ ...order, lines: [line, { ...line, component: 12 }] }]);
    await click("Split view");
    expect(find(".previewLines").textContent).toContain("Board");
    await reload([{ ...order, revision: 2, lines: [{ ...line, lineId: "other", component: 12 }] }]);
    expect(find(".previewLines").textContent).not.toContain("Board");
    expect(find(".previewLines").textContent).toContain("LED");
});

test("a zero exchange rate needs an explicit payment before applying, copying or replacing", async () => {
    const { saved } = await open(4, [order]);
    await click("Edit · Cart");
    await click("Price and delivery · Board");
    await click(field("Currency"));
    await click("USD");
    await fill(field("Rate in UAH"), "0");
    for (const action of ["Apply", "Copy item", "Replace component"]) {
        expect(control(action).hasAttribute("disabled")).toBe(true);
    }
    await fill(field("Paid per unit · UAH"), "52");
    await click("Apply");
    await click("Save");
    expect(saved[0]?.lines[0]).toMatchObject({ currency: "USD", rate: 0, paid: 5200 });
});
