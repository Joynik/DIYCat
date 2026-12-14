import { Button, Group, Select, Stack, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { categoryKey, categoryLabel, categoryPaths, type Entry, lineKopecks } from "./ledger";
import { Pager } from "./Pager";
import { filterItems, filters, purchaseItems } from "./purchases";
import { Stage, stageName } from "./Stage";
import { Photo, Tool, type Translate } from "./ui";
const searchIcon = <Search size={16} />;
const keys = ["category", "store", "carrier", "stage"] as const;

const unique = (items: string[]) => {
    const values = Array.from(new Set(items.filter(Boolean)));
    values.sort();
    return values;
};
export function PurchaseItems({
    entries,
    parts,
    t,
    open,
}: {
    entries: Entry[];
    parts: Part[];
    t: Translate;
    open: React.MouseEventHandler<HTMLButtonElement>;
}) {
    const [q, set] = React.useState(filters);
    const [size, setSize] = React.useState(25);
    const [page, go] = React.useState(1);
    const resize = React.useCallback((value: number) => {
        setSize(value);
        go(1);
    }, []);
    const items = React.useMemo(() => purchaseItems(entries, parts), [entries, parts]);
    const rows = React.useMemo(() => filterItems(items, entries, q), [items, entries, q]);
    const current = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
    const patch = React.useCallback((changes: Partial<typeof filters>) => {
        set((old) => ({ ...old, ...changes }));
        go(1);
    }, []);
    const reset = React.useCallback(() => patch(filters), [patch]);
    const handlers = React.useMemo(
        () => keys.map((key) => (value: string | null) => patch({ [key]: value ?? "" })),
        [patch],
    );
    const search = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => patch({ search: e.target.value }),
        [patch],
    );
    const sort = React.useCallback((v: string | null) => patch({ sort: v ?? "date" }), [patch]);
    const flip = React.useCallback(() => patch({ desc: !q.desc }), [patch, q.desc]);
    const labels = [
        t("Category", "Категория", "Категорія"),
        t("Store", "Магазин", "Магазин"),
        t("Carrier", "Перевозчик", "Перевізник"),
        t("Status", "Статус", "Статус"),
    ];
    const paths = React.useMemo(() => categoryPaths(entries), [entries]);
    const options = React.useMemo(() => {
        return [
            unique(
                items.flatMap(
                    ({ part }) => paths.get(part.category)?.map(categoryKey) ?? [part.category],
                ),
            ).map((value) => ({ value, label: categoryLabel(paths.get(value)) ?? value })),
            unique(items.map((x) => x.order.group)),
            unique(items.map((x) => x.line.delivery)),
            unique(items.map((x) => x.order.status)).map((value) => ({
                value,
                label: stageName(entries, "purchases", value, t),
            })),
        ];
    }, [entries, items, t, paths]);
    const sorts = React.useMemo(
        () =>
            Object.entries({
                date: t("Order date", "Дата заказа", "Дата замовлення"),
                product: t("Component", "Компонент", "Компонент"),
                category: t("Category", "Категория", "Категорія"),
                order: t("Order ID", "Номер закупки", "Номер закупівлі"),
                store: t("Store", "Магазин", "Магазин"),
                uah: t("Unit price · UAH", "Цена за шт. · грн", "Ціна за шт. · грн"),
                foreign: t("Original price", "Исходная цена", "Початкова ціна"),
                quantity: t("Quantity", "Количество", "Кількість"),
                carrier: t("Carrier", "Перевозчик", "Перевізник"),
                tracking: t("Tracking number", "Трек-номер", "Трек-номер"),
            }).map(([value, label]) => ({ value, label })),
        [t],
    );
    return (
        <Stack>
            <Group wrap="nowrap">
                <TextInput
                    flex={1}
                    leftSection={searchIcon}
                    aria-label={t("Search items", "Поиск позиций", "Пошук позицій")}
                    placeholder={t(
                        "Component, order, seller or tracking number",
                        "Деталь, заказ, продавец или трек-номер",
                        "Деталь, замовлення, продавець або трек-номер",
                    )}
                    value={q.search}
                    onChange={search}
                />
                <Select
                    aria-label={t("Sort by", "Сортировка", "Сортування")}
                    data={sorts}
                    value={q.sort}
                    onChange={sort}
                    allowDeselect={false}
                />
                <Tool
                    icon={q.desc ? ArrowDown : ArrowUp}
                    label={t("Reverse order", "Обратный порядок", "Зворотний порядок")}
                    click={flip}
                />
            </Group>
            <div className="filters">
                {keys.map((key, i) => (
                    <Select
                        key={key}
                        searchable
                        clearable
                        placeholder={labels[i]}
                        aria-label={labels[i]}
                        value={q[key] || null}
                        data={options[i]}
                        onChange={handlers[i]}
                    />
                ))}
            </div>
            <Group justify="space-between">
                <b>
                    {t("Items", "Позиции", "Позиції")} · {rows.length}
                </b>
                <Button variant="default" onClick={reset}>
                    {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
                </Button>
            </Group>
            {rows.length === 0 && (
                <p>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</p>
            )}
            {rows
                .slice((current - 1) * size, current * size)
                .map(({ order, line, part, index }) => (
                    <button
                        className="record purchaseLine"
                        key={order.id + "-" + index}
                        value={order.id}
                        onClick={open}
                    >
                        <Photo p={part} />
                        <span>
                            <b>{part.name}</b>
                            <small>
                                {[
                                    categoryLabel(paths.get(part.category)) ?? part.category,
                                    order.group,
                                    line.seller,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </small>
                        </span>
                        <span>
                            {order.name} · #{order.id} ·{" "}
                            <Stage entries={entries} kind="purchases" value={order.status} t={t} />
                            <small>{[order.date, order.number].filter(Boolean).join(" · ")}</small>
                            <small>
                                {[line.delivery, line.tracking].filter(Boolean).join(" · ")}
                            </small>
                        </span>
                        <span>
                            <b>
                                {line.quantity} × {(line.amount / 100).toFixed(2)} {line.currency}
                            </b>
                            <small>{(lineKopecks(line) / 100).toFixed(2)} ₴</small>
                        </span>
                    </button>
                ))}
            <Pager page={current} count={rows.length} size={size} go={go} resize={resize} t={t} />
        </Stack>
    );
}
