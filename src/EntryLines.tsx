import { Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { ArrowDown, ArrowUp, Package, Plus } from "lucide-react";
import * as React from "react";

import { partIndex } from "./catalog";
import { copyPosition, emptyLine, type Entry, type Line, projectStock, total } from "./ledger";
import { PartPicker } from "./PartPicker";
import { Position } from "./Position";
import { replacePart } from "./positions";
import { positionSorts } from "./PurchaseItems";
import { draftIndexes } from "./purchases";
import { orderTotal, type Rates, rateSource } from "./rates";
import { Tool } from "./ui";
import type { WorkspaceProps } from "./Workspace";
export function EntryLines({
    original,
    form,
    parts,
    paths,
    entries,
    t,
    prefs,
    rates,
    offline,
}: Pick<WorkspaceProps, "parts" | "paths" | "entries" | "t" | "prefs"> & {
    form: UseFormReturnType<Entry>;
    original: Entry;
    rates: Rates | null;
    offline: boolean;
}) {
    const { values: v, setFieldValue } = form;
    const kind = v.kind;
    const purchase = kind === "purchase";
    const [picking, pick] = React.useState(false);
    const show = React.useCallback(() => pick(true), []);
    const hide = React.useCallback(() => pick(false), []);
    const add = React.useCallback(
        (value: string | null) => {
            if (value !== null) {
                pick(false);
                setFieldValue("lines", (old) => [
                    ...old,
                    { ...emptyLine, lineId: crypto.randomUUID(), component: Number(value) },
                ]);
            }
        },
        [setFieldValue],
    );

    const [sort, sortBy] = React.useState<string | null>(null);
    const [desc, reverse] = React.useState(false);
    const flip = React.useCallback(() => reverse((value) => !value), []);
    const sorts = React.useMemo(() => (purchase ? positionSorts(t, true) : []), [t, purchase]);
    const indexes = React.useMemo(
        () => draftIndexes(v, parts, sort ?? "", desc),
        [v, parts, sort, desc],
    );
    const [replacement, replace] = React.useState<{ index: number; line: Line } | null>(null);
    const stopReplace = React.useCallback(() => replace(null), []);
    const selectReplacement = React.useCallback(
        (id: string | null) => {
            if (replacement !== null && id !== null) {
                setFieldValue("lines", (old) =>
                    replacePart(old, replacement.index, Number(id), purchase, replacement.line),
                );
                replace(null);
            }
        },
        [purchase, replacement, setFieldValue],
    );
    const [removed, remember] = React.useState<{ line: Line; index: number } | null>(null);
    const undo = React.useCallback(() => {
        if (removed) {
            setFieldValue("lines", (old) => {
                const copy = old.slice();
                copy.splice(removed.index, 0, removed.line);
                return copy;
            });
            remember(null);
        }
    }, [removed, setFieldValue]);
    const controls = React.useMemo(
        () =>
            v.lines.map((_, index) => ({
                copy: (line: Line) =>
                    setFieldValue("lines", (old) => copyPosition(old, index, line)),
                change: (patch: Partial<Line>) =>
                    setFieldValue("lines", (old) =>
                        old.map((line, i) => (i === index ? Object.assign({}, line, patch) : line)),
                    ),
                replace: (line: Line) => replace({ index, line }),
                remove: () => {
                    remember({ line: v.lines[index], index });
                    setFieldValue("lines", (old) => old.filter((_line, i) => i !== index));
                },
            })),
        [v.lines, setFieldValue],
    );
    const partById = partIndex(parts);
    const previous = React.useMemo(
        () =>
            new Map(
                original.kind === "expense" && original.id >= 0
                    ? original.lines.map((l) => [l.component, l.quantity])
                    : [],
            ),
        [original],
    );
    const selectedIds = v.lines.map((line) => line.component).join(",");
    const excluded = purchase ? "" : selectedIds;
    const replaceLabel = t("Replace component", "Заменить компонент", "Замінити компонент");
    const canUndo =
        removed && (purchase || !v.lines.some((line) => line.component === removed.line.component));
    const addLabel = t("Add component", "Добавить компонент", "Додати компонент");
    const stock = kind === "project" ? projectStock(v, partById) : null;
    return (
        <Stack className="lineEditor">
            <Group justify="space-between">
                <h2>
                    {purchase
                        ? t("Order items", "Позиции заказа", "Позиції замовлення")
                        : stock
                          ? t("Project components", "Состав проекта", "Склад проєкту")
                          : t("Components", "Компоненты", "Компоненти")}
                </h2>
                {purchase && (v.lines.length > 1 || sort) && (
                    <Group>
                        <Select
                            w={160}
                            clearable
                            placeholder={t(
                                "Original order",
                                "Исходный порядок",
                                "Початковий порядок",
                            )}
                            aria-label={t("Sort items", "Сортировка позиций", "Сортування позицій")}
                            value={sort}
                            data={sorts}
                            onChange={sortBy}
                        />
                        {sort && (
                            <Tool
                                icon={desc ? ArrowDown : ArrowUp}
                                label={t("Reverse order", "Обратный порядок", "Зворотний порядок")}
                                click={flip}
                            />
                        )}
                    </Group>
                )}
                {v.lines.length > 0 && (
                    <Button variant="default" onClick={show}>
                        <Plus size={16} />
                        {addLabel}
                    </Button>
                )}
            </Group>
            {form.errors.lines && <small role="alert">{form.errors.lines}</small>}
            <Modal
                opened={picking}
                onClose={hide}
                title={t("Select component", "Выбор компонента", "Вибір компонента")}
                centered
                size={600}
            >
                <PartPicker
                    parts={parts}
                    paths={paths}
                    exclude={excluded}
                    t={t}
                    label={t("Add component", "Добавить компонент", "Додати компонент")}
                    onPick={add}
                />
            </Modal>
            {replacement !== null && (
                <Modal
                    opened
                    centered
                    size="lg"
                    onClose={stopReplace}
                    title={replaceLabel + " · " + partById.get(replacement.line.component)?.name}
                >
                    <PartPicker
                        parts={parts}
                        paths={paths}
                        exclude={excluded}
                        t={t}
                        label={replaceLabel}
                        onPick={selectReplacement}
                    />
                </Modal>
            )}
            {canUndo && (
                <Group aria-live="polite">
                    {partById.get(removed.line.component)?.name}
                    <Button variant="default" onClick={undo}>
                        {t("Undo removal", "Вернуть позицию", "Повернути позицію")}
                    </Button>
                </Group>
            )}
            {!v.lines.length ? (
                <Stack className="emptyLines" align="center">
                    <Package size={30} />
                    <b>
                        {purchase
                            ? t(
                                  "Add the first item",
                                  "Добавьте первую позицию",
                                  "Додайте першу позицію",
                              )
                            : stock
                              ? t(
                                    "Add components to the project",
                                    "Добавьте компоненты в проект",
                                    "Додайте компоненти до проєкту",
                                )
                              : t(
                                    "Choose components to write off",
                                    "Выберите детали для списания",
                                    "Виберіть деталі для списання",
                                )}
                    </b>
                    <Button onClick={show}>
                        <Plus size={16} />
                        {addLabel}
                    </Button>
                </Stack>
            ) : (
                <>
                    <div className="positionHeading">
                        <span>{t("Component", "Компонент", "Компонент")}</span>
                        <span>{t("Qty", "Кол-во", "Кількість")}</span>
                        <span>
                            {purchase
                                ? t("Per unit", "За шт.", "За шт.")
                                : t("Available", "Есть", "Є")}
                        </span>
                        <span>
                            {purchase
                                ? t("Total", "Сумма", "Сума")
                                : stock
                                  ? t("Shortage", "Дефицит", "Дефіцит")
                                  : t("Left", "Останется", "Залишиться")}
                        </span>
                    </div>
                    {indexes.map((i) => {
                        const line = v.lines[i];
                        const part = partById.get(line.component);
                        return part ? (
                            <Position
                                orderName={v.number || v.name || t("Order", "Заказ", "Замовлення")}
                                prefs={prefs}
                                entries={entries}
                                rates={rates}
                                key={purchase ? line.lineId : part.id}
                                row={line}
                                available={part.stock + (previous.get(part.id) ?? 0)}
                                part={part}
                                kind={kind}
                                t={t}
                                {...controls[i]}
                            />
                        ) : null;
                    })}
                    {stock && (
                        <b>
                            {stock.ready} {t("of", "из", "з")} {stock.count}{" "}
                            {t("items in stock", "позиций в наличии", "позицій у наявності")}
                        </b>
                    )}
                    {stock && stock.missing.length > 0 && (
                        <Text c="orange">
                            {t("Missing", "Не хватает", "Бракує")} ·{" "}
                            {stock.missing
                                .map((m) => partById.get(m.component)?.name + " × " + m.quantity)
                                .join(", ")}
                        </Text>
                    )}
                    {kind === "expense" && (
                        <b>
                            {t("Write off", "К списанию", "До списання")} ·{" "}
                            {v.lines.reduce((sum, line) => sum + line.quantity, 0)}
                        </b>
                    )}
                    {purchase && (
                        <h2>
                            {t("Total", "Итого", "Разом")} · {orderTotal(v, prefs, rates)}
                        </h2>
                    )}
                    {purchase && offline && (
                        <small>
                            {t(
                                "NBU unavailable. Enter rates manually.",
                                "НБУ недоступен. Введите курс вручную.",
                                "НБУ недоступний. Введіть курс вручну.",
                            )}
                        </small>
                    )}
                    {purchase &&
                        rates &&
                        v.lines.every(
                            (line) => line.currency === "UAH" || rates.values[line.currency],
                        ) && (
                            <small>
                                {Array.from(new Set(v.lines.map((row) => row.currency)))
                                    .filter((code) => code !== "UAH")
                                    .map((code) => (
                                        <span key={code}>
                                            {code} · {rateSource(code, rates, prefs, t)} ·{" "}
                                        </span>
                                    ))}
                                {total(v, rates.values).toFixed(2)} ₴
                            </small>
                        )}
                </>
            )}
        </Stack>
    );
}
