import { expect, test } from "bun:test";

import { blank } from "../src/catalog";
import { emptyEntry } from "../src/ledger";
import {
    defaults,
    displayValue,
    inheritedRules,
    issue,
    normalizeValue,
    plain,
    previewFields,
    type Rule,
} from "../src/specs";

const en = (label: string) => label;
test("preview preserves each interface source and respects category labels across languages", () => {
    const schema = { Інтерфейси: { ...plain, kind: "checkbox" } } as const;
    const part = { ...blank, interfaces: ["UART", "I²C"], values: { Інтерфейси: '["I²C","SPI"]' } };
    expect(previewFields(schema, part, en)).toEqual({ Інтерфейси: "I²C, SPI, UART" });
    expect(part.values.Інтерфейси).toBe('["I²C","SPI"]');
    expect(part.interfaces).toEqual(["UART", "I²C"]);
    expect(previewFields({}, { ...blank, interfaces: ["SPI"] }, en)).toEqual({ Interfaces: "SPI" });
});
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
        expect(issue(numeric, value, en)).toBe("Check the value");
    }
    expect(issue(numeric, "-20", en)).toBeNull();
    expect(issue({ ...plain, kind: "range" }, "-20 ... 10", en)).toBeNull();
    expect(issue({ ...plain, kind: "range" }, "20 ... 10", en)).toBe("Check range order");
    expect(issue({ ...plain, kind: "pair" }, "42", en)).toBe("Enter both values");
    expect(displayValue({ ...plain, kind: "pair" }, "12x5", "mm", en)).toBe("12 × 5 mm");
});
test("choice fields reject unknown values and display readable labels", () => {
    const multi: Rule = { ...plain, kind: "checkbox", options: ["A", "B"], required: true };
    for (const value of ["[]", '["C"]', '["A","A"]', "abc"]) {
        expect(issue(multi, value, en)).toBe("Check the value");
    }
    expect(issue(multi, '["A","B"]', en)).toBeNull();
    expect(displayValue(multi, '["A","B"]', undefined, en)).toBe("A, B");
    expect(issue({ ...multi, kind: "radio" }, "C", en)).toBe("Check the value");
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
test("empty fields display a localized fallback without modifying the record", () => {
    const schema = {
        Water: { ...plain, kind: "boolean", showNoWhenEmpty: true },
        Modes: { ...plain, kind: "checkbox", showNoWhenEmpty: true },
        Blank: plain,
    } satisfies Record<string, Rule>;
    const part = { ...blank, values: { Modes: "[]" }, units: { Modes: "V" } };
    expect(previewFields(schema, part, (_en, ru) => ru)).toEqual({
        Water: "Нет",
        Modes: "Нет",
        Blank: "",
    });
    expect(part.values).toEqual({ Modes: "[]" });
    expect(issue({ ...schema.Water, required: true }, "", en)).toBe("Required");
});
test("signed numbers, range display and optional second dimension", () => {
    const range: Rule = {
        ...plain,
        kind: "range",
        showSigns: true,
        orderedRange: false,
        allowSingleValue: false,
    };
    expect(issue(range, "10 ... -5", en)).toBeNull();
    expect(issue(range, "0", en)).toBe("Enter both values");
    expect(displayValue(range, "10 ... -5", "V", en, "", "", "to")).toBe("+10 to -5 V");
    expect(displayValue(range, "0 ... +1", undefined, en)).toBe("0 … +1");
    expect(displayValue({ ...range, showSigns: false }, "+1 ... +2", undefined, en)).toBe("1 … 2");
    const pair: Rule = { ...plain, kind: "pair", requireBothValues: false };
    expect(normalizeValue(pair, "x0")).toBe("0");
    expect(issue(pair, "0", en)).toBeNull();
    expect(
        displayValue(
            { ...numeric, allowSignBefore: true, allowSignAfter: true },
            "0",
            "V",
            en,
            "≤",
            "max",
        ),
    ).toBe("≤ 0 max V");
});
test("unrestricted fields accept extra choices but reject duplicates", () => {
    const rule: Rule = { ...plain, kind: "radio", restrictChoices: false };
    expect(issue(rule, "custom", en, true)).toBeNull();
    expect(issue({ ...rule, kind: "checkbox" }, '["custom"]', en)).toBeNull();
    expect(issue({ ...rule, kind: "checkbox" }, '["A","A"]', en)).toBe("Check the value");
});

test("condition matrix across all field kinds and all three interface languages", () => {
    for (const required of [false, true]) {
        for (const showNoWhenEmpty of [false, true]) {
            const base = { ...plain, required, showNoWhenEmpty };
            for (const kind of [
                "string",
                "text",
                "range",
                "pair",
                "number",
                "radio",
                "checkbox",
                "boolean",
            ] as const) {
                const rule = { ...base, kind };
                expect(issue(rule, "", en)).toBe(required ? "Required" : null);
                for (const [i, no] of ["No", "Нет", "Ні"].entries()) {
                    expect(displayValue(rule, "", undefined, (...labels) => labels[i])).toBe(
                        showNoWhenEmpty ? no : "",
                    );
                }
            }
            for (const flag of [false, true]) {
                for (const orderedRange of [false, true]) {
                    for (const showSigns of [false, true]) {
                        const range: Rule = {
                            ...base,
                            kind: "range",
                            showSigns,
                            allowSingleValue: flag,
                            orderedRange,
                            separator: "→",
                        };
                        expect(Boolean(issue(range, "3", en))).toBe(!flag);
                        expect(Boolean(issue(range, "3 ... 1", en))).toBe(orderedRange);
                        expect(displayValue(range, "-3 ... 2", "V", en)).toBe(
                            showSigns ? "-3 → +2 V" : "-3 → 2 V",
                        );
                    }
                    const number: Rule = {
                        ...base,
                        kind: "number",
                        allowSignBefore: flag,
                        allowSignAfter: orderedRange,
                    };
                    expect(displayValue(number, "3", "V", en, "≤", "max")).toBe(
                        (flag ? "≤ " : "") + "3" + (orderedRange ? " max" : "") + " V",
                    );
                }
                expect(
                    Boolean(issue({ ...base, kind: "pair", requireBothValues: flag }, "3", en)),
                ).toBe(flag);
                for (const kind of ["radio", "checkbox"] as const) {
                    expect(
                        Boolean(
                            issue(
                                { ...base, kind, options: ["A"], restrictChoices: flag },
                                kind === "radio" ? "B" : '["B"]',
                                en,
                            ),
                        ),
                    ).toBe(flag);
                }
            }
        }
    }
});

test("an empty measurement stays unitless after reopening", () => {
    const rules = { Temp: { ...numeric, initial: "" } };
    expect(defaults(rules, { ...blank, id: 8 }).units).toEqual({});
    expect(defaults(rules, { ...blank, id: 8, values: { Temp: "" } }).units).toEqual({});
    expect(defaults(rules, { ...blank, id: 8, values: { Temp: "2" } }).units.Temp).toBe("°C");
});

test("invalid field definitions block saving even if the default value is empty", () => {
    expect(issue({ ...numeric, min: "1", max: "0" }, "", en, true)).toBe("Check the limits");
    expect(issue({ ...numeric, min: "1", max: "1" }, "1", en, true)).toBeNull();
    for (const kind of ["checkbox", "radio"] as const) {
        const rule = { ...plain, kind, options: [] };
        expect(issue(rule, "", en, true)).toBe("Add choices");
        expect(issue({ ...rule, restrictChoices: false }, "", en, true)).toBeNull();
    }
});
