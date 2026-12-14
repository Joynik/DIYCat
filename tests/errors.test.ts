import { expect, test } from "bun:test";

import { errorMessage } from "../src/errors";
import type { Translate } from "../src/ui";

const ru: Translate = (_, r) => r;
const uk: Translate = (_, __, u) => u;
test("native errors retain the CSV row and field when switching language", () => {
    const error = "CSV 14: units|Power | input";
    expect(errorMessage(error, ru)).toBe(
        "Строка CSV 14 · Power | input · Проверьте единицу измерения.",
    );
    expect(errorMessage(error, uk)).toContain("Рядок CSV 14 · Power | input · Перевірте");
    expect(errorMessage(error, (en) => en)).toContain(
        "CSV row 14 · Power | input · Check the unit",
    );
});
test("unrecognized native messages never reveal raw details", () => {
    for (const raw of ["constructor", "__proto__", "OS failure|private path", "/private/example"]) {
        expect(errorMessage(raw, ru)).toBe(errorMessage("unknown", ru));
    }
});
test("folder, settings, media and stock errors give specific recovery messages", () => {
    for (const key of [
        "access",
        "emptyFolder",
        "differentLibrary",
        "photos",
        "stock",
        "settings",
        "busy",
        "stale",
        "archive",
        "space",
    ]) {
        for (const translate of [ru, uk]) {
            expect(errorMessage(key, translate)).not.toBe(errorMessage("unknown", translate));
        }
    }
});
