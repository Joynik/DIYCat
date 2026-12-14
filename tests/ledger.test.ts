import { expect, test } from "bun:test";

import { blank, matches } from "../src/catalog";
import {
    applyMovement,
    categoryLabel,
    categoryPaths,
    emptyEntry,
    emptyLine,
    localFields,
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
