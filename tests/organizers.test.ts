import { expect, test } from "bun:test";

import { emptyEntry } from "../src/ledger";
import { binMatch, layoutIssue, resizeOrganizer, storageChoices } from "../src/organizers";

const cabinet = { name: "Radio", rows: 2, columns: 2, bins: ["A", "", "Shelf", "Д-03"] };
const layout = { ...emptyEntry("reference"), name: "organizers", organizers: [cabinet] };
test("a physical bin keeps its coordinates and an occupied edge blocks shrinking", () => {
    expect(resizeOrganizer(cabinet, 3, 3)?.bins).toEqual([
        "A",
        "",
        "",
        "Shelf",
        "Д-03",
        "",
        "",
        "",
        "",
    ]);
    expect(resizeOrganizer(cabinet, 1, 2)).toBeNull();
    expect(resizeOrganizer(cabinet, 2, 1)).toBeNull();
    expect(resizeOrganizer(cabinet, 13, 2)).toBeNull();
    expect(resizeOrganizer({ ...cabinet, bins: ["A", "", "B", ""] }, 2, 1)?.bins).toEqual([
        "A",
        "B",
    ]);
});
test("mapped locations are unique and exact, absent layouts use the old illustration", () => {
    expect(binMatch([layout], "Д-03")).toMatchObject({ index: 3 });
    expect(binMatch([layout], "д-03")).toBeNull();
    expect(binMatch([layout], "")).toBeNull();
    expect(binMatch([layout], "A-03")).toBeNull();
    expect(binMatch([], "A-03")).toMatchObject({ index: 2 });
    expect(binMatch([{ ...layout, organizers: [] }], "A-03")).toBeNull();
    expect(layoutIssue([cabinet, { ...cabinet, name: "Box", bins: ["a", "", "", ""] }])).toBe(
        "location",
    );
    expect(layoutIssue([cabinet, { ...cabinet, name: "radio", bins: ["B", "", "", ""] }])).toBe(
        "name",
    );
});
test("mapped and free-text locations remain available without duplicates", () => {
    const locations = { ...emptyEntry("reference"), name: "locations", fields: ["Drawer", "A"] };
    expect(storageChoices([layout, locations], "Elsewhere")).toEqual([
        "Drawer",
        "A",
        "Shelf",
        "Д-03",
        "Elsewhere",
    ]);
});
