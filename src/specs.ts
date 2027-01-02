import type { Part } from "./catalog";
import type { Entry } from "./ledger";
import type { Translate } from "./ui";

export const kinds = {
    string: ["Short text", "Строка", "Рядок"],
    text: ["Long text", "Текст", "Текст"],
    number: ["Number", "Число", "Число"],
    range: ["Range", "Диапазон", "Діапазон"],
    pair: ["Pair", "Пара", "Пара"],
    boolean: ["Yes / No", "Да / Нет", "Так / Ні"],
    radio: ["Single choice", "Один вариант", "Один варіант"],
    checkbox: ["Multiple choice", "Несколько вариантов", "Кілька варіантів"],
} satisfies Record<string, [string, string, string]>;
export type Rule = {
    kind: keyof typeof kinds;
    initial: string;
    prefix?: string;
    suffix?: string;
    separator?: string;
    showNoWhenEmpty?: boolean;
    allowSignBefore?: boolean;
    allowSignAfter?: boolean;
    allowSingleValue?: boolean;
    orderedRange?: boolean;
    showSigns?: boolean;
    requireBothValues?: boolean;
    restrictChoices?: boolean;
    units: string[];
    options: string[];
    min: string;
    max: string;
    required: boolean;
};
export type Rules = Record<string, Rule>;
export const plain: Rule = {
    kind: "string",
    initial: "",
    units: [],
    options: [],
    min: "",
    max: "",
    required: false,
};
export function fieldRule(rules: Rules | undefined, key: string) {
    return rules && Object.hasOwn(rules, key) ? rules[key] : plain;
}
export function inheritedSources(path: Entry[] | undefined) {
    const result = new Map<string, { key: string; owner: Entry; rule: Rule }>();
    for (const row of path ?? []) {
        for (const key of row.fields) {
            if (!result.has(key)) {
                result.set(key, { key, owner: row, rule: fieldRule(row.rules, key) });
            }
        }
    }
    return Array.from(result.values());
}
export function inheritedRules(path: Entry[] | undefined): Rules {
    return Object.fromEntries(inheritedSources(path).map(({ key, rule }) => [key, rule]));
}
export function defaults(rules: Rules, part?: Part) {
    const values = new Map(Object.entries(part?.values ?? {}));
    const units = new Map(Object.entries(part?.units ?? {}));
    for (const [key, rule] of Object.entries(rules)) {
        if (!values.has(key) && rule.initial !== "") {
            values.set(key, rule.initial);
        }
        if (!units.has(key) && rule.units.length && values.get(key)?.trim()) {
            units.set(key, rule.units[0]);
        }
    }
    return { values: Object.fromEntries(values), units: Object.fromEntries(units) };
}
export function isKind(value: string): value is Rule["kind"] {
    return Object.hasOwn(kinds, value);
}
export function choices(value: string): string[] | null {
    if (!value) {
        return [];
    }
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? parsed : null;
    } catch {
        return null;
    }
}
const numeric = (v: string) =>
    /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v) && Number.isFinite(Number(v));
export function normalizeValue(rule: Rule, value: string) {
    const split =
        rule.kind === "pair" && rule.requireBothValues === false
            ? "x"
            : rule.kind === "range" && rule.allowSingleValue !== false
              ? " ... "
              : "";
    return split && value.startsWith(split) ? value.slice(split.length) : value;
}
export function issue(rule: Rule, value: string, t: Translate, definition = false) {
    value = normalizeValue(rule, value);
    const { kind, required, options, min, max } = rule;
    const invalid = t("Check the value", "Проверьте значение", "Перевірте значення");
    if (definition) {
        if (
            (kind === "radio" || kind === "checkbox") &&
            rule.restrictChoices !== false &&
            !options.length
        ) {
            return t("Add choices", "Добавьте варианты", "Додайте варіанти");
        }
        if (
            (min && !numeric(min)) ||
            (max && !numeric(max)) ||
            (min && max && Number(min) > Number(max))
        ) {
            return t("Check the limits", "Проверьте границы", "Перевірте межі");
        }
    }
    if (!value.trim()) {
        return !definition && required
            ? t("Required", "Обязательное поле", "Обов’язкове поле")
            : null;
    }
    if (
        kind === "number" &&
        (!numeric(value) ||
            (min && Number(value) < Number(min)) ||
            (max && Number(value) > Number(max)))
    ) {
        return invalid;
    }
    if (kind === "range" || kind === "pair") {
        const pair = kind === "pair";
        const args = value.split(pair ? "x" : " ... ");
        if (
            (args.length !== 2 || args.includes("")) &&
            (pair ? rule.requireBothValues !== false : rule.allowSingleValue === false)
        ) {
            return t("Enter both values", "Введите оба значения", "Введіть обидва значення");
        }
        if (args.length > 2 || !args.every(numeric)) {
            return invalid;
        }
        if (!pair && rule.orderedRange !== false && Number(args[0]) > Number(args[1])) {
            return t("Check range order", "Проверьте порядок границ", "Перевірте порядок меж");
        }
    }
    if (kind === "boolean" && value !== "true" && value !== "false") {
        return invalid;
    }
    if (kind === "radio" && rule.restrictChoices !== false && !options.includes(value)) {
        return invalid;
    }
    if (kind === "checkbox") {
        const selected = choices(value);
        if (
            !selected ||
            (required && !selected.length) ||
            new Set(selected).size !== selected.length ||
            selected.some(
                (x) =>
                    !x.trim() ||
                    x.trim() !== x ||
                    (rule.restrictChoices !== false && !options.includes(x)),
            )
        ) {
            return invalid;
        }
    }
    return null;
}
export function displayValue(
    rule: Rule,
    value: string,
    unit: string | undefined,
    t: Translate,
    before = "",
    after = "",
    separator = "…",
) {
    if (!value.trim() || (rule.kind === "checkbox" && choices(value)?.length === 0)) {
        return rule.showNoWhenEmpty ? t("No", "Нет", "Ні") : "";
    }
    let text = value;
    if (rule.kind === "checkbox") {
        text = choices(value)?.join(", ") ?? value;
    }
    if (rule.kind === "boolean" && ["true", "false"].includes(value)) {
        text = value === "true" ? t("Yes", "Да", "Так") : t("No", "Нет", "Ні");
    }
    if (rule.kind === "pair") {
        text = value.replace("x", " × ");
    }
    if (rule.kind === "range") {
        text = value
            .split(" ... ")
            .map((v) => (rule.showSigns && Number(v) > 0 ? "+" : "") + v.replace(/^\+/, ""))
            .join(" " + (rule.separator || separator) + " ");
    }
    if (rule.kind === "number") {
        text =
            (rule.allowSignBefore && before ? before + " " : (rule.prefix ?? "")) +
            value +
            (rule.allowSignAfter && after ? " " + after : (rule.suffix ?? ""));
    }
    return text && unit ? text + " " + unit : text;
}

const get = (map: Record<string, string>, key: string) => (Object.hasOwn(map, key) ? map[key] : "");
const interfaceLabels = ["Interfaces", "Интерфейсы", "Інтерфейси"] as const;

export function interfaceField(schema: Rules | undefined) {
    return schema && interfaceLabels.find((key) => Object.hasOwn(schema, key));
}

export function previewFields(schema: Rules, part: Part, t: Translate, separator?: string) {
    const { values, units } = defaults(schema, part);
    const keys = new Set([...Object.keys(schema), ...Object.keys(values)]);
    const fields: Record<string, string> = Object.fromEntries(
        Array.from(keys, (key) => {
            const rule = fieldRule(schema, key);
            const unit = get(units, key);
            const labelUnit = rule.kind === "checkbox" && unit && choices(get(values, key))?.length;
            return [
                labelUnit ? key + " (" + unit + ")" : key,
                displayValue(
                    rule,
                    get(values, key),
                    labelUnit ? "" : unit,
                    t,
                    get(part.signBefore, key),
                    get(part.signAfter, key),
                    separator,
                ),
            ];
        }),
    );
    if (part.interfaces.length) {
        const key = interfaceField(schema) ?? t(...interfaceLabels);
        const current = get(values, key);
        const selected =
            fieldRule(schema, key).kind === "checkbox" && !get(units, key)
                ? choices(current)
                : null;
        const ports = selected ?? get(fields, key).split(/,\s*/).filter(Boolean);
        fields[key] = [...new Set([...ports, ...part.interfaces])].join(", ");
    }
    return fields;
}

export function transferFields(
    part: Part,
    category: string,
    paths: Map<string, Entry[]>,
    rules: Rules,
) {
    const owners = (categoryKey: string) =>
        new Map(inheritedSources(paths.get(categoryKey)).map(({ key, owner }) => [key, owner.id]));
    const old = owners(part.category),
        next = owners(category);
    const keep = (name: string) => old.has(name) && old.get(name) === next.get(name);
    const subset = (map: Record<string, string>) =>
        Object.fromEntries(Object.entries(map).filter(([key]) => keep(key)));
    const dropped = new Set<string>();
    for (const map of [part.values, part.units, part.signBefore, part.signAfter]) {
        for (const [key, value] of Object.entries(map)) {
            if (value && !keep(key)) {
                dropped.add(key);
            }
        }
    }
    return {
        dropped: [...dropped],
        ...defaults(rules, { ...part, values: subset(part.values), units: subset(part.units) }),
        signBefore: subset(part.signBefore),
        signAfter: subset(part.signAfter),
    };
}
