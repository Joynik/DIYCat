import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { latestRead } from "../src/latestRead";
import {
    categoryPaths,
    emptyEntry,
    emptyLine,
    filterChoices,
    journalDefaults,
    journalRows,
    lineKopecks,
} from "../src/ledger";
import { transferFields } from "../src/specs";

test("large fractional conversions round once to the nearest kopeck", () => {
    expect(
        lineKopecks({
            ...emptyLine,
            quantity: 50001,
            amount: 509783,
            rate: 415553,
            currency: "USD",
        }),
    ).toBe(1059230459180);
});
test("sibling changes retain only fields inherited from the same category", () => {
    const root = { ...emptyEntry("category"), id: 1, name: "A", fields: ["V"] };
    const child = { ...root, id: 2, name: "B", parent: 1, fields: ["Size"] };
    const sibling = { ...child, id: 3, name: "C" };
    const part = {
        ...blank,
        category: "B",
        values: { V: "12", Size: "2" },
        units: { V: "V" },
        signBefore: { V: "±" },
    };
    const next = transferFields(part, "C", categoryPaths([root, child, sibling]), {});
    expect(next.values).toEqual({ V: "12" });
    expect(next.units).toEqual({ V: "V" });
    expect(next.signBefore).toEqual({ V: "±" });
    expect(next.dropped).toEqual(["Size"]);
});
test("collapsed descendants do not consume a page and remain searchable", () => {
    const root = { ...emptyEntry("category"), id: 1, name: "Root" };
    const rows = [
        root,
        { ...root, id: 2, name: "Hidden", parent: 1 },
        { ...root, id: 3, name: "Next" },
    ];
    const query = { ...journalDefaults("category"), size: 2 };
    const hidden = new Set([2]);
    expect(journalRows(rows, new Map(), query, hidden).visible.map((e) => e.name)).toEqual([
        "Root",
        "Next",
    ]);
    expect(journalRows(rows, new Map(), { ...query, search: "hid" }, hidden).visible[0].id).toBe(2);
});

test("journal search matches order numbers, stores and project groups", () => {
    const purchase = {
        ...emptyEntry("purchase"),
        id: 2,
        name: "Power",
        group: "Outlet",
        number: "ABC-123",
    };
    const project = { ...emptyEntry("project"), id: 3, name: "Station", group: "Outdoor" };
    for (const [entry, search] of [
        [purchase, "abc-123"],
        [purchase, "outlet"],
        [project, "outdoor"],
    ] as const) {
        expect(
            journalRows(
                [entry],
                new Map(),
                { ...journalDefaults(entry.kind), search },
                undefined,
                "catalog",
            ).visible,
        ).toEqual([entry]);
    }
});

test("filters preserve configured order, unused choices and historical values", () => {
    expect(filterChoices(["Zulu", "Alpha", "Idle"], ["Other", "Zulu", "", "Other"])).toEqual([
        "Zulu",
        "Alpha",
        "Idle",
        "Other",
    ]);
});

test("an older focus response cannot replace a more recent snapshot", async () => {
    const shown: string[] = [];
    const failures: unknown[] = [];
    const { run: read } = latestRead<string>(
        (value) => shown.push(value),
        (error) => failures.push(error),
    );
    let reply!: (x: string) => void;
    const slow = read(
        () =>
            new Promise<string>((resolve) => {
                reply = resolve;
            }),
    );
    await read(() => Promise.resolve("new"));
    reply("old");
    await slow;
    expect(shown).toEqual(["new"]);
    expect(failures).toEqual([]);
});

test("a repeated field on a child keeps the first defining ancestor when moving", () => {
    const parent = { ...emptyEntry("category"), id: 1, name: "Parent", fields: ["Voltage"] };
    const child = { ...parent, id: 2, name: "Board", parent: 1 };
    const target = { ...child, id: 3, name: "Sensor", fields: [] };
    const part = {
        ...blank,
        category: "Board",
        values: { Voltage: "5" },
        units: { Voltage: "V" },
        signAfter: { Voltage: "max" },
    };
    const next = transferFields(part, target.name, categoryPaths([parent, child, target]), {});
    expect(next.dropped).toEqual([]);
    expect(next.values).toEqual(part.values);
    expect(next.units).toEqual(part.units);
    expect(next.signAfter).toEqual(part.signAfter);
});

test("a cancelled library read cannot overwrite the next library or display an obsolete error", async () => {
    const shown: string[] = [];
    const errors: unknown[] = [];
    const reader = latestRead<string>(
        (v) => shown.push(v),
        (error) => errors.push(error),
    );
    const stale = Promise.withResolvers<string>();
    const pending = reader.run(() => stale.promise);
    reader.cancel();
    stale.resolve("old library");
    await pending;
    expect(shown).toEqual([]);
    const older = Promise.withResolvers<string>();
    const slow = reader.run(() => older.promise);
    await reader.run(() => Promise.resolve("new library"));
    older.reject("old error");
    await slow;
    expect(errors).toEqual([]);
    await reader.run(() => Promise.reject(new Error("current failure")));
    expect(errors).toEqual([new Error("current failure")]);
    expect(shown).toEqual(["new library"]);
});
test("category transfer warns once per lost unit or sign even before entering a value", () => {
    const part = {
        ...blank,
        category: "Meters",
        units: { Voltage: "mV", Power: "" },
        signAfter: { Voltage: "±", Current: "~" },
    };
    const next = transferFields(part, "Tools", new Map(), {});
    expect(next.dropped).toEqual(["Voltage", "Current"]);
});
