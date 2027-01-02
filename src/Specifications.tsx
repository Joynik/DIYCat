import {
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
    Textarea,
    TextInput,
} from "@mantine/core";
import { X } from "lucide-react";
import * as React from "react";

import { SortRow } from "./SortRow";
import { choices, fieldRule, isKind, issue, kinds, plain, type Rule, type Rules } from "./specs";
import { Tool } from "./ui";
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
            changeUnit(name, v ?? "");
        },
        [changeUnit, name],
    );
    const clearProps = React.useMemo(
        () => ({
            "aria-hidden": false,
            tabIndex: 0,
            "aria-label": t("Clear unit", "Очистить единицу", "Очистити одиницю"),
        }),
        [t],
    );
    const setBefore = React.useCallback(
        (v: string) => changeSign(name, "signBefore", v),
        [changeSign, name],
    );
    const setAfter = React.useCallback(
        (v: string) => changeSign(name, "signAfter", v),
        [changeSign, name],
    );
    const update = React.useCallback(
        (_: string, v: string) => {
            change(name, v);
            if (v.trim() && !unit && rule.units.length) {
                changeUnit(name, rule.units[0]);
            }
        },
        [change, name, unit, rule.units, changeUnit],
    );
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
                {rule.units.length > 0 && (
                    <Select
                        w="30%"
                        allowDeselect={false}
                        clearable={!value.trim()}
                        clearButtonProps={clearProps}
                        placeholder={t("None", "Нет", "Немає")}
                        label={t("Unit", "Единица", "Одиниця")}
                        data={rule.units}
                        value={unit || null}
                        onChange={select}
                    />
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
    done: () => void;
    rename: (from: string, to: string) => boolean;
    lists: { units: string[]; signs: string[]; separators: string[]; defaultSeparator: string };
    t: Translate;
    name: string;
    rule: Rule;
    update: (name: string, rule: Rule) => void;
};
function Configure({ done, lists, t, name, rule, update, rename }: Config) {
    const [next, setNext] = React.useState(name);
    const [conflict, fail] = React.useState(false);
    const changeName = React.useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setNext(event.currentTarget.value);
        fail(false);
    }, []);
    const applyName = React.useCallback(() => {
        if (next.trim() === name) {
            done();
            return;
        }
        if (!rename(name, next.trim())) {
            fail(true);
        }
    }, [done, rename, name, next]);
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
    return (
        <Stack className="fieldConfig">
            <Group justify="space-between">
                <h2>{name || t("New field", "Новое поле", "Нове поле")}</h2>
                {!name && (
                    <Button variant="default" onClick={done}>
                        {t("Cancel", "Отмена", "Скасувати")}
                    </Button>
                )}
                <Button
                    variant={name ? "default" : "filled"}
                    disabled={!next.trim()}
                    onClick={applyName}
                >
                    {!name
                        ? t("Add", "Добавить", "Додати")
                        : next.trim() === name
                          ? t("Done", "Готово", "Готово")
                          : t("Rename", "Переименовать", "Перейменувати")}
                </Button>
            </Group>
            <SimpleGrid cols={2}>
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
                <Value
                    t={t}
                    name={name}
                    rule={rule}
                    value={rule.initial}
                    change={initial}
                    submitted
                    definition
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
                    label={t("Range separator", "Разделитель диапазона", "Роздільник діапазону")}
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
            {["number", "pair", "range", "radio", "checkbox"].includes(rule.kind) && (
                <>
                    {" "}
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
                </>
            )}
            <SimpleGrid cols={2}>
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
            </SimpleGrid>
            <Stack className="defaultPreview">
                <b>{t("Default value", "Значение по умолчанию", "Типове значення")}</b>
                <Value t={t} name={name} rule={rule} value={rule.initial} change={initial} />
            </Stack>
        </Stack>
    );
}
export function Definitions({
    selected,
    select,
    children,
    adding,
    start,
    cancel,
    error,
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
    selected: string;
    select: (name: string) => void;
    children: React.ReactNode;
    adding: Rule | null;
    start: () => void;
    cancel: () => void;
    error?: React.ReactNode;
    rename: Config["rename"];
    reorder: (names: string[]) => void;
    lists: Config["lists"];
    rules: Rules;
    update: Config["update"];
}) {
    const general = React.useCallback(() => select(""), [select]);
    const pickField = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => select(e.currentTarget.value),
        [select],
    );
    const remove = React.useMemo(
        () => names.map((name) => () => reorder(names.filter((n) => n !== name))),
        [names, reorder],
    );
    const fields = React.useMemo(() => names.map((name, i) => ({ name, id: i + 1 })), [names]);
    const move = React.useCallback(
        (next: typeof fields) => reorder(next.map((row) => row.name)),
        [reorder],
    );
    const configuring = !!adding || (!!selected && names.includes(selected));
    return (
        <div className="formColumns">
            <Stack className="formRail fieldOrder" gap="xs" inert={!!adding}>
                <button
                    type="button"
                    className="fieldChoice"
                    aria-pressed={!adding && !selected}
                    onClick={general}
                >
                    {t("General", "Общие параметры", "Загальні параметри")}
                </button>
                <b className="fieldGroupTitle">
                    {t("Specifications", "Характеристики", "Характеристики")}
                </b>
                {names.map((name, index) => {
                    const rule = fieldRule(rules, name);
                    return (
                        <SortRow
                            scope="fields"
                            rows={fields}
                            index={index}
                            save={move}
                            t={t}
                            key={name}
                        >
                            <button
                                type="button"
                                className="fieldChoice"
                                aria-pressed={!adding && name === selected}
                                value={name}
                                onClick={pickField}
                            >
                                {name}
                                {rule.required ? " *" : ""}
                                <small
                                    role={issue(rule, rule.initial, t, true) ? "alert" : undefined}
                                >
                                    {t(...kinds[rule.kind])} {rule.units.join(" / ")}
                                </small>
                            </button>
                            <Tool
                                icon={X}
                                label={t("Remove", "Удалить", "Видалити") + " · " + name}
                                click={remove[index]}
                            />
                        </SortRow>
                    );
                })}
                {!adding && (
                    <Button variant="default" onClick={start}>
                        + {t("Add field", "Добавить поле", "Додати поле")}
                    </Button>
                )}
                {error && <small role="alert">{error}</small>}
            </Stack>
            <React.Activity mode={configuring ? "hidden" : "visible"}>{children}</React.Activity>
            {configuring && (
                <Configure
                    key={adding ? "" : selected}
                    done={adding ? cancel : general}
                    name={adding ? "" : selected}
                    rule={adding ?? fieldRule(rules, selected)}
                    update={update}
                    lists={lists}
                    t={t}
                    rename={rename}
                />
            )}
        </div>
    );
}
