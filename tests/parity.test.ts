import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { categoryPaths, emptyEntry, emptyLine } from "../src/ledger";
import { formatDimension, minorUnits, pickerParts, replacePart, webLink } from "../src/positions";
import { filterItems, filters, purchaseItems } from "../src/purchases";
const root = { ...emptyEntry("category"), id: 10, name: "Parent" };
const paths = categoryPaths([root, { ...root, id: 11, parent: 10, name: "Child" }]);
const parts = ["Parent", "Child", "Outside"].map((category, i) =>
    Object.assign({}, blank, {
        id: i + 1,
        category,
        name: "Sensor " + i,
    }),
);
const lines = [
    {
        ...emptyLine,
        component: 1,
        seller: "X",
        rate: 412345,
        quantity: 4,
        amount: 45,
        tracking: "AB",
        lineId: "L1",
    },
    { ...emptyLine, component: 2, seller: "A" },
];
test("picker includes descendants and only purchases permit repeated components", () => {
    expect(pickerParts(parts, paths, "Parent", new Set([1])).map((p) => p.id)).toEqual([2]);
    expect(pickerParts(parts, paths, "Parent", new Set()).map((p) => p.id)).toEqual([1, 2]);
    expect(replacePart(lines, 0, 2, false)).toBe(lines);
    expect(replacePart(lines, 0, 2, true)[0]).toEqual({ ...lines[0], component: 2 });
    expect(lines[0].component).toBe(1);
});
test("read-only order sorting does not change stored lines", () => {
    const order = { ...emptyEntry("purchase"), lines };
    expect(
        filterItems(purchaseItems([order], parts), [], {
            ...filters,
            sort: "seller",
            desc: false,
        }).map((i) => i.line.seller),
    ).toEqual(["A", "X"]);
    expect(order.lines[0].seller).toBe("X");
});
test("format dimensions without losing precision and validate links before save", () => {
    expect(["0.00", "10.0500", "12,3400", "5", "1.0000000000010"].map(formatDimension)).toEqual([
        "0",
        "10.05",
        "12,34",
        "5",
        "1.000000000001",
    ]);
    expect(webLink("https://example.org")).toBe(true);
    expect(webLink("broken")).toBe(false);
    expect(webLink("https://u@example.org")).toBe(false);
});

test("a decimal comma and a decimal point never inflate pasted prices", () => {
    expect(minorUnits("12,35", 2)).toBe(1235);
    expect(minorUnits("12.35", 2)).toBe(1235);
    expect(minorUnits("41,2304", 4)).toBe(412304);
    expect(minorUnits("1.234", 2)).toBeUndefined();
    expect(minorUnits("1,234.00", 2)).toBeUndefined();
    expect(minorUnits("90071992547409.92", 2)).toBeUndefined();
});
