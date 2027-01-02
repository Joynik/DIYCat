import { expect, test } from "bun:test";

import { folderName, libraryOptions } from "../src/libraryNames";
const primary = { path: "/Volumes/Drive/DIYCat", uuid: "123" };
const copy = { path: "/Volumes/Backup/DIYCat", uuid: "123" };
const policy = { startup: false, exit: false, daily: false, hour: 0, keep: 1 };

test("library labels hide parent directories and retain exact CLI targets", () => {
    expect(folderName("/data/catalog/Мастерская/")).toBe("Мастерская");
    const state = {
        policy,
        location: primary,
        libraries: [copy],
        names: { [copy.path]: "Archive" },
    };
    const options = libraryOptions(state);
    expect(options.map((o) => o.label)).toEqual(["DIYCat", "Archive"]);
    expect(options[1].location).toEqual(copy);
    expect(options[1].value).toBe(copy.path);
    expect(libraryOptions(null)).toEqual([]);
});

test("duplicate folder names remain distinct and stable after switching", () => {
    const original = libraryOptions({ policy, location: primary, libraries: [copy] });
    const switched = libraryOptions({ policy, location: copy, libraries: [primary] });
    expect(original[0].label).not.toBe(original[1].label);
    expect(switched[1]).toEqual(original[0]);
    expect(switched[0]).toEqual(original[1]);
});
