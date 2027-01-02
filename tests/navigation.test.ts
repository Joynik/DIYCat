import { expect, test } from "bun:test";

import { visit } from "../src/navigation";

test("browsing keeps only the catalog and the last visited journal", () => {
    let route = { page: 1, journal: null as number | null };
    for (const page of [3, 1, 3, 1]) {
        route = visit(route, page);
        expect(route).toEqual({ page, journal: 3 });
    }
    expect(visit(route, 4)).toEqual({ page: 4, journal: 4 });
    for (const page of [0, 2, 5, 6, 9]) {
        expect(visit(visit(route, page), 1)).toEqual({ page: 1, journal: null });
    }
});

test("a fresh catalog never reopens a hidden order list after editing or switching libraries", () => {
    const orders = visit({ page: 1, journal: null }, 4);
    expect(visit(orders, "reset")).toEqual({ page: 1, journal: null });
    expect(visit(visit(orders, 1), "reset")).toEqual({ page: 1, journal: null });
});
