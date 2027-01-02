import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import {
    applyMovement,
    copyPosition,
    emptyEntry,
    emptyLine,
    purchaseStatuses,
    total,
} from "../src/ledger";
import { comparePrices, filterItems, filters, purchaseItems } from "../src/purchases";
const part = { ...blank, id: 7, name: "Sensor", category: "Child" };
const order = {
    ...emptyEntry("purchase"),
    group: "Market",
    status: "in_transit",
    number: "Order-24",
    lines: [
        {
            ...emptyLine,
            component: 7,
            quantity: 2,
            amount: 150,
            currency: "USD",
            rate: 400000,
            tracking: "TR-55",
            delivery: "Mail",
        },
    ],
};
test("copies have independent prices, quantities and stock effects", () => {
    const lines = copyPosition(order.lines, 0);
    expect(lines[1].lineId).not.toBe(lines[0].lineId);
    lines[1].quantity = 3;
    lines[1].amount = 100;
    const copy = { ...order, lines };
    expect(total(copy)).toBe(240);
    expect(total(order)).toBe(120);
    expect(applyMovement([part], undefined, copy)[0].stock).toBe(0);
    const received = { ...copy, status: "received" };
    const [posted] = applyMovement([part], copy, received);
    expect(posted.stock).toBe(5);
    expect(applyMovement([posted], received, received)[0].stock).toBe(5);
});
test("line filters include descendant categories and compare stored UAH prices", () => {
    const parent = { ...emptyEntry("category"), name: "Parent", id: 1 };
    const child = { ...parent, name: "Child", parent: 1, id: 2 };
    const other = {
        ...order,
        group: "Other",
        lines: [{ ...emptyLine, component: 7, amount: 800 }],
    };
    const items = purchaseItems([order, other, parent], [part]);
    const q = {
        ...filters,
        category: "Parent",
        search: "tr-55",
        carrier: "Mail",
        stage: "in_transit",
        store: "Market",
    };
    expect(filterItems(items, [parent, child], q)).toEqual([items[0]]);
    expect(filterItems(items, [parent, child], { ...q, stage: "received" })).toHaveLength(0);
    expect(filterItems(items, [], { ...filters, sort: "uah" })[0].order).toBe(order);
    expect(filterItems(items, [], { ...filters, sort: "foreign" })[0].order).toBe(other);
});
test("custom pending stages keep the receipt action and historical values", () => {
    const stages = { ...emptyEntry("reference"), name: "purchases", fields: ["Ready"] };
    expect(purchaseStatuses([stages], "in_transit")).toEqual(["Ready", "in_transit", "received"]);
    expect(purchaseStatuses([stages], "received")).toEqual(["Ready", "received"]);
});
test("price comparison uses unit cost, paid amounts and unknown prices", () => {
    const items = purchaseItems(
        [
            {
                ...order,
                lines: [
                    { ...emptyLine, component: 7, quantity: 5, amount: 130 },
                    { ...emptyLine, component: 7, quantity: 30, amount: 20, paid: 110 },
                    { ...emptyLine, component: 7 },
                ],
            },
        ],
        [part],
    );
    const groups = comparePrices(items);
    expect(groups[0].best).toBe(110);
    expect(comparePrices(items.slice(1))[0].best).toBeNull();
    expect(groups[0].offers.map((item) => item.unit)).toEqual([110, 130, null]);
    expect(items.map((item) => item.index)).toEqual([0, 1, 2]);
});

test("comparison keeps namesakes separate and never promotes a tie or an unknown price", () => {
    const other = { ...part, id: 8 };
    const lines = [
        { ...emptyLine, component: 7, amount: 400, quantity: 2 },
        { ...emptyLine, component: 8, amount: 90 },
        { ...emptyLine, component: 7, amount: 10, currency: "USD", rate: 400000 },
        { ...emptyLine, component: 8, amount: 0 },
    ];
    const groups = comparePrices(purchaseItems([{ ...order, lines }], [part, other]));
    expect(
        groups.map((group) => [group.part.id, group.best, group.offers.map((offer) => offer.unit)]),
    ).toEqual([
        [7, null, [400, 400]],
        [8, null, [90, null]],
    ]);
});
