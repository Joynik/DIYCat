import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import {
    applyMovement,
    categoryPaths,
    categoryTotals,
    emptyEntry,
    inventory,
    nestedBranches,
    treePage,
} from "../src/ledger";
import { generateSlug } from "../src/slug";

test("slugs retain Cyrillic names, normalize punctuation and skip taken suffixes", () => {
    expect(generateSlug("Разъём USB-C", [])).toBe("razyom-usb-c");
    expect(generateSlug("Їжа, ґанок і ЄС", [])).toBe("yizha-ganok-i-yes");
    expect(generateSlug("Світло", new Set(["svitlo", "svitlo-2"]))).toBe("svitlo-3");
    expect(generateSlug("Д".repeat(300), []).length).toBeLessThanOrEqual(180);
});
test("tree pages include ancestors once and count nested cards", () => {
    const root = { ...emptyEntry("category"), id: 1, name: "A" };
    const left = { ...root, id: 2, parent: 1, name: "B" };
    const right = { ...left, id: 3, name: "C" };
    const paths = categoryPaths([right, left, root]);
    expect(treePage([left, right], paths)).toEqual([root, left, right]);
    const counts = categoryTotals(
        [
            { ...blank, category: "B" },
            { ...blank, category: "C" },
        ],
        paths,
    );
    expect(counts.get(1)).toBe(2);
    expect(counts.get(3)).toBe(1);
});
test("stock groups count cards and limit the active shortage list", () => {
    const parts = [5, 4, 4, 3, 2, 1, 0, 0].map((stock, id) =>
        Object.assign({}, blank, {
            id,
            stock,
            active: id !== 7,
        }),
    );
    const summary = inventory(parts);
    expect(summary).toMatchObject({ units: 19, empty: 2, low: 5, available: 1 });
    expect(summary.shortage.map((p) => p.stock)).toEqual([0, 1, 2, 3, 4]);
    expect(applyMovement(parts, undefined, emptyEntry("category"))).toBe(parts);
});

test("only nested branches start folded in a new category tree", () => {
    const root = { ...emptyEntry("category"), id: 1 };
    const second = { ...root, id: 2 };
    const branch = { ...root, id: 3, parent: 1 };
    const inner = { ...root, id: 4, parent: 3 };
    const leaf = { ...root, id: 5, parent: 4 };
    expect(nestedBranches([root, second, branch, inner, leaf])).toEqual(new Set([3, 4]));
});
