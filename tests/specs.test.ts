import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { emptyEntry } from "../src/ledger";
import { defaults, displayValue, inheritedRules, issue, plain, type Rule } from "../src/specs";

const en = (label: string) => label;
const numeric: Rule = {
    ...plain,
    kind: "number",
    min: "-20",
    max: "80",
    units: ["°C", "K"],
    required: true,
    initial: "20",
};

test("local inheritance keeps parent rules and leaves stored values untouched", () => {
    const parent = {
        ...emptyEntry("category"),
        name: "A",
        fields: ["Temp"],
        rules: { Temp: numeric },
    };
    const child = { ...emptyEntry("category"), name: "B", fields: ["Temp", "Notes"] };
    const rules = inheritedRules([parent, child]);
    expect(rules.Temp).toEqual(numeric);
    expect(rules.Notes).toEqual(plain);
    expect(defaults(rules)).toEqual({ values: { Temp: "20" }, units: { Temp: "°C" } });
    const part = { ...blank, values: { Temp: "0" }, units: { Temp: "K" } };
    expect(defaults(rules, part)).toEqual({ values: part.values, units: part.units });
    expect(defaults(rules, { ...part, values: { Temp: "" } }).values.Temp).toBe("");
    expect(displayValue(numeric, "0", "°C", en)).toBe("0 °C");
});
test("numeric limits, range and pair validation", () => {
    expect(issue(numeric, "", en)).toBe("Required");
    expect(issue(numeric, "", en, true)).toBeNull();
    for (const value of ["NaN", "Infinity", "0x12", "81", "-21"]) {
        expect(issue(numeric, value, en)).toBeTruthy();
    }
    expect(issue(numeric, "-20", en)).toBeNull();
    expect(issue({ ...plain, kind: "range" }, "-20 ... 10", en)).toBeNull();
    expect(issue({ ...plain, kind: "range" }, "20 ... 10", en)).toBeTruthy();
    expect(issue({ ...plain, kind: "pair" }, "42", en)).toBeTruthy();
    expect(displayValue({ ...plain, kind: "pair" }, "12x5", "mm", en)).toBe("12 × 5 mm");
});
test("choice fields reject unknown values and display readable labels", () => {
    const multi: Rule = { ...plain, kind: "checkbox", options: ["A", "B"], required: true };
    for (const value of ["[]", '["C"]', '["A","A"]', "abc"]) {
        expect(issue(multi, value, en)).toBeTruthy();
    }
    expect(issue(multi, '["A","B"]', en)).toBeNull();
    expect(displayValue(multi, '["A","B"]', undefined, en)).toBe("A, B");
    expect(issue({ ...multi, kind: "radio" }, "C", en)).toBeTruthy();
    expect(displayValue({ ...plain, kind: "boolean" }, "false", undefined, en)).toBe("No");
});

test("custom signs and range separators affect display only", () => {
    expect(
        displayValue({ ...plain, kind: "number", prefix: "±", suffix: "%" }, "5", undefined, en),
    ).toBe("±5%");
    expect(displayValue({ ...plain, kind: "range", separator: "–" }, "1 ... 2", "V", en)).toBe(
        "1 – 2 V",
    );
});
