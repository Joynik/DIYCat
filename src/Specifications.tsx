import {
    Accordion,
    Autocomplete,
    Button,
    Group,
    MultiSelect,
    NumberInput,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    TagsInput,
    Text,
    Textarea,
    TextInput,
} from "@mantine/core";
import * as React from "react";

import { X, SlidersHorizontal } from "lucide-react";
import { Tool } from "./ui";
import { SortRow } from "./SortRow";
import { choices, fieldRule, isKind, issue, kinds, plain, type Rule, type Rules } from "./specs";
import type { Translate } from "./ui";

type Props = {
    t: Translate;
    name: string;
    rule: Rule;
    value: string;
    change: (key: string, value: string) => void;
    definition?: boolean;
    submitted?: boolean;
};
function Value({ t, name, rule, value, change, definition = false, submitted = false }: Props) {
    const { kind, options } = rule;
    const label = definition ? t("Default value", "По умолчанию", "За замовчуванням") : name;
    const error = submitted || value ? issue(rule, value, t, definition) : null;
    const attrs = { label, withAsterisk: rule.required && !definition, error };
    const set = React.useCallback(
        (v: string | number | bigint | null) => change(name, String(v ?? "")),
        [change, name],
    );
    const text = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            set(e.currentTarget.value),
        [set],
    );
    const multiple = React.useCallback(
        (v: string[]) => set(v.length ? JSON.stringify(v) : ""),
        [set],
    );
    const yesNo = React.useMemo(
        () => [
            { label: t("Yes", "Да", "Так"), value: "true" },
            { label: t("No", "Нет", "Ні"), value: "false" },
        ],
        [t],
    );
    const selected = React.useMemo(() => choices(value) ?? [], [value]);
    const pair = kind === "pair";
    const separator = pair ? "x" : " ... ";
    const [a = "", b = ""] = value.split(separator);
    const first = React.useCallback(
        (v: number | string) => set(b ? v + separator + b : String(v)),
        [b, separator, set],
    );
    const second = React.useCallback(
        (v: number | string) => set(v === "" ? a : a + separator + v),
        [a, separator, set],
    );
    if (kind === "radio" && rule.restrictChoices === false) {
        return <Autocomplete {...attrs} value={value} data={options} onChange={set} />;
    }
    if (kind === "checkbox" && rule.restrictChoices === false) {
        return <TagsInput {...attrs} value={selected} data={options} onChange={multiple} />;
    }
    if (kind === "radio" || kind === "boolean") {
        return (
            <Select
                {...attrs}
                clearable
                data={kind === "radio" ? options : yesNo}
                value={value || null}
                onChange={set}
            />
        );
    }
    if (kind === "checkbox") {
        return <MultiSelect {...attrs} data={options} value={selected} onChange={multiple} />;
    }
    if (kind === "number") {
        return (
            <NumberInput
                {...attrs}
                hideControls
                value={value}
                onChange={set}
                description={
                    rule.min || rule.max
                        ? (rule.min || "−∞") + " … " + (rule.max || "∞")
                        : undefined
                }
            />
        );
    }
    if (kind === "range" || pair) {
        return (
            <SimpleGrid cols={2}>
                <NumberInput
                    {...attrs}
                    hideControls
                    label={label + " · " + (pair ? "1" : t("From", "От", "Від"))}
                    value={a}
                    onChange={first}
                />
                <NumberInput
                    hideControls
                    label={label + " · " + (pair ? "2" : t("To", "До", "До"))}
                    value={b}
                    onChange={second}
                />
            </SimpleGrid>
        );
    }
    if (kind === "text") {
        return <Textarea {...attrs} value={value} onChange={text} autosize minRows={2} />;
    }
    return <TextInput {...attrs} value={value} onChange={text} />;
}

export function Specification({
    t,
    name,
    rule,
    value,
    change,
    unit,
    changeUnit,
    submitted,
    label,
    signs,
    before,
    after,
    changeSign,
}: Props & {
    signs: string[];
    before: string;
    after: string;
    changeSign: (name: string, side: "signBefore" | "signAfter", v: string) => void;
    label: string;
    unit: string;
    changeUnit: (name: string, unit: string) => void;
}) {
    const select = React.useCallback(
        (v: string | null) => {
            if (v) {
                changeUnit(name, v);
            }
        },
        [changeUnit, name],
    );
    const setBefore = React.useCallback(
        (v: string) => changeSign(name, "signBefore", v),
        [changeSign, name],
    );
    const setAfter = React.useCallback(
        (v: string) => changeSign(name, "signAfter", v),
        [changeSign, name],
    );
    const update = React.useCallback((_: string, v: string) => change(name, v), [change, name]);
    return (
        <Stack gap="xs">
            <Group wrap="nowrap" align="end" gap="xs">
                <div className="spacer">
                    <Value
                        t={t}
                        name={label}
                        rule={rule}
                        value={value}
                        change={update}
                        submitted={submitted}
                    />
                </div>
                {rule.units.length > 1 ? (
                    <Select
                        w="30%"
                        allowDeselect={false}
                        label={t("Unit", "Единица", "Одиниця")}
                        data={rule.units}
                        value={unit}
                        onChange={select}
                    />
                ) : (
                    unit && <Text>{unit}</Text>
                )}
            </Group>
            {rule.kind === "number" && (rule.allowSignBefore || rule.allowSignAfter) && (
                <Group grow>
                    {rule.allowSignBefore && (
                        <Autocomplete
                            maxLength={64}
                            data={signs}
                            label={t("Sign before", "Знак перед числом", "Знак перед числом")}
                            placeholder={rule.prefix}
                            value={before}
                            onChange={setBefore}
                        />
                    )}
                    {rule.allowSignAfter && (
                        <Autocomplete
                            maxLength={64}
                            data={signs}
                            label={t("Sign after", "Знак после числа", "Знак після числа")}
                            placeholder={rule.suffix}
                            value={after}
                            onChange={setAfter}
                        />
                    )}
                </Group>
            )}
        </Stack>
    );
}
type Config = {
    rename: (from: string, to: string) => boolean;
    lists: { units: string[]; signs: string[]; separators: string[]; defaultSeparator: string };
    t: Translate;
    name: string;
    rule: Rule;
    update: (name: string, rule: Rule) => void;
};
function Configure({ lists, t, name, rule, update, rename }: Config) {
    const [next, setNext] = React.useState(name);
    const [conflict, fail] = React.useState(false);
    const changeName = React.useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setNext(event.currentTarget.value);
        fail(false);
    }, []);
    const applyName = React.useCallback(() => {
        if (!rename(name, next.trim())) {
            fail(true);
        }
    }, [rename, name, next]);
    const types = React.useMemo(
        () => Object.entries(kinds).map(([value, title]) => ({ value, label: t(...title) })),
        [t],
    );
    const patch = React.useCallback(
        (delta: Partial<Rule>) => update(name, { ...rule, ...delta }),
        [update, name, rule],
    );
    const type = React.useCallback(
        (v: string | null) => {
            if (v && v !== rule.kind && isKind(v)) {
                update(name, {
                    ...plain,
                    kind: v,
                    required: rule.required,
                    showNoWhenEmpty: rule.showNoWhenEmpty,
                    units: rule.units,
                });
            }
        },
        [update, name, rule],
    );
    const toggle = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) =>
            patch({ [e.currentTarget.name]: e.currentTarget.checked }),
        [patch],
    );
    const prefix = React.useCallback((v: string) => patch({ prefix: v }), [patch]);
    const suffix = React.useCallback((v: string) => patch({ suffix: v }), [patch]);
    const separator = React.useCallback((v: string) => patch({ separator: v }), [patch]);
    const units = React.useCallback((v: string[]) => patch({ units: v }), [patch]);
    const options = React.useCallback((v: string[]) => patch({ options: v }), [patch]);
    const initial = React.useCallback((_: string, v: string) => patch({ initial: v }), [patch]);
    const required = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => patch({ required: e.currentTarget.checked }),
        [patch],
    );
    const min = React.useCallback((v: number | string) => patch({ min: String(v) }), [patch]);
    const max = React.useCallback((v: number | string) => patch({ max: String(v) }), [patch]);
    const error = issue(rule, rule.initial, t, true);
    return (
        <Accordion.Item value={name}>
            <Accordion.Control icon={<SlidersHorizontal size={16} />}>
                <Group justify="space-between">
                    <b>{name}</b>
                    <Text size="sm" c={error ? "red" : undefined}>
                        {t(...kinds[rule.kind])}
                        {rule.required ? " *" : ""} {rule.units.join(" / ")}
                    </Text>
                </Group>
            </Accordion.Control>
            <Accordion.Panel>
                <Stack>
                    <Group align="end">
                        <TextInput
                            flex={1}
                            label={t("Field name", "Название поля", "Назва поля")}
                            value={next}
                            maxLength={120}
                            onChange={changeName}
                            error={
                                conflict
                                    ? t("Name already used", "Название занято", "Назва зайнята")
                                    : undefined
                            }
                        />
                        <Button
                            type="button"
                            variant="default"
                            disabled={!next.trim() || next.trim() === name}
                            onClick={applyName}
                        >
                            {t("Rename", "Переименовать", "Перейменувати")}
                        </Button>
                    </Group>
                    <SimpleGrid cols={2}>
                        <Select
                            label={t("Field type", "Тип поля", "Тип поля")}
                            value={rule.kind}
                            data={types}
                            allowDeselect={false}
                            onChange={type}
                        />
                        <TagsInput
                            label={t(
                                "Units · first is the default",
                                "Единицы · первая по умолчанию",
                                "Одиниці · перша за замовчуванням",
                            )}
                            data={lists.units}
                            value={rule.units}
                            onChange={units}
                        />
                    </SimpleGrid>
                    {rule.kind === "number" && (
                        <SimpleGrid cols={2}>
                            <Autocomplete
                                maxLength={120}
                                label={t("Before number", "Перед числом", "Перед числом")}
                                value={rule.prefix ?? ""}
                                data={lists.signs}
                                onChange={prefix}
                            />
                            <Autocomplete
                                maxLength={120}
                                label={t("After number", "После числа", "Після числа")}
                                value={rule.suffix ?? ""}
                                data={lists.signs}
                                onChange={suffix}
                            />
                        </SimpleGrid>
                    )}
                    {rule.kind === "range" && (
                        <Autocomplete
                            maxLength={120}
                            label={t(
                                "Range separator",
                                "Разделитель диапазона",
                                "Роздільник діапазону",
                            )}
                            placeholder={lists.defaultSeparator}
                            data={lists.separators}
                            value={rule.separator ?? ""}
                            onChange={separator}
                        />
                    )}
                    {(rule.kind === "radio" || rule.kind === "checkbox") && (
                        <TagsInput
                            label={t("Choices", "Варианты", "Варіанти")}
                            value={rule.options}
                            onChange={options}
                        />
                    )}
                    {rule.kind === "number" && (
                        <SimpleGrid cols={2}>
                            <NumberInput
                                hideControls
                                label={t("Minimum", "Минимум", "Мінімум")}
                                value={rule.min}
                                onChange={min}
                            />
                            <NumberInput
                                hideControls
                                label={t("Maximum", "Максимум", "Максимум")}
                                value={rule.max}
                                onChange={max}
                            />
                        </SimpleGrid>
                    )}
                    <SimpleGrid cols={2}>
                        {rule.kind === "number" && (
                            <>
                                <Switch
                                    name="allowSignBefore"
                                    label={t(
                                        "Allow a sign before each value",
                                        "Знак перед числом в карточке",
                                        "Знак перед числом у картці",
                                    )}
                                    checked={!!rule.allowSignBefore}
                                    onChange={toggle}
                                />
                                <Switch
                                    name="allowSignAfter"
                                    label={t(
                                        "Allow a sign after each value",
                                        "Знак после числа в карточке",
                                        "Знак після числа у картці",
                                    )}
                                    checked={!!rule.allowSignAfter}
                                    onChange={toggle}
                                />
                            </>
                        )}
                        {rule.kind === "range" && (
                            <>
                                <Switch
                                    name="allowSingleValue"
                                    label={t(
                                        "Allow a single value",
                                        "Разрешить одно значение",
                                        "Дозволити одне значення",
                                    )}
                                    checked={rule.allowSingleValue !== false}
                                    onChange={toggle}
                                />
                                <Switch
                                    name="orderedRange"
                                    label={t(
                                        "Require ascending order",
                                        "Границы по возрастанию",
                                        "Межі за зростанням",
                                    )}
                                    checked={rule.orderedRange !== false}
                                    onChange={toggle}
                                />
                                <Switch
                                    name="showSigns"
                                    label={t(
                                        "Show + for positive values",
                                        "Показывать + у положительных чисел",
                                        "Показувати + у додатних чисел",
                                    )}
                                    checked={!!rule.showSigns}
                                    onChange={toggle}
                                />
                            </>
                        )}
                        {rule.kind === "pair" && (
                            <Switch
                                name="requireBothValues"
                                label={t(
                                    "Require both numbers",
                                    "Требовать оба числа",
                                    "Вимагати обидва числа",
                                )}
                                checked={rule.requireBothValues !== false}
                                onChange={toggle}
                            />
                        )}
                        {(rule.kind === "checkbox" || rule.kind === "radio") && (
                            <Switch
                                name="restrictChoices"
                                label={t(
                                    "Limit to listed choices",
                                    "Только варианты из списка",
                                    "Лише варіанти зі списку",
                                )}
                                checked={rule.restrictChoices !== false}
                                onChange={toggle}
                            />
                        )}
                    </SimpleGrid>
                    <Value
                        t={t}
                        name={name}
                        rule={rule}
                        value={rule.initial}
                        change={initial}
                        submitted
                        definition
                    />
                    <Switch
                        name="showNoWhenEmpty"
                        label={t(
                            "Show “No” when empty",
                            "Показывать «Нет» для пустого поля",
                            "Показувати «Ні» для порожнього поля",
                        )}
                        checked={!!rule.showNoWhenEmpty}
                        onChange={toggle}
                    />
                    <Switch
                        label={t("Required", "Обязательное поле", "Обов’язкове поле")}
                        checked={rule.required}
                        onChange={required}
                    />
                </Stack>
            </Accordion.Panel>
        </Accordion.Item>
    );
}
export function Definitions({
    rename,
    reorder,
    lists,
    t,
    names,
    rules,
    update,
}: {
    t: Translate;
    names: string[];
    rename: Config["rename"];
    reorder: (names: string[]) => void;
    lists: Config["lists"];
    rules: Rules;
    update: Config["update"];
}) {
    const fields = React.useMemo(() => names.map((name, i) => ({ name, id: i + 1 })), [names]);
    const move = React.useCallback(
        (next: typeof fields) => reorder(next.map((row) => row.name)),
        [reorder],
    );
    return (
        <Accordion keepMounted={false} variant="contained" className="fieldOrder">
            {names.map((name, index) => (
                <SortRow rows={fields} index={index} save={move} t={t} key={name}>
                    <Configure
                        rename={rename}
                        lists={lists}
                        key={name}
                        t={t}
                        name={name}
                        rule={fieldRule(rules, name)}
                        update={update}
                    />
                    <Tool
                        icon={X}
                        label={t("Remove", "Удалить", "Видалити") + " · " + name}
                        click={() => reorder(names.filter((n) => n !== name))}
                    />
                </SortRow>
            ))}
        </Accordion>
    );
}
