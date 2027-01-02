import { Button, Group, Select, Stack, Table, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { Details, OrderLinks } from "./Details";
import {
    categoryLabel,
    categoryPaths,
    type Entry,
    filterChoices,
    lineKopecks,
    purchaseStatuses,
    reference,
} from "./ledger";
import { Pager } from "./Pager";
import { PositionBrowser } from "./PositionBrowser";
import { comparePrices, filterItems, filters, type Item, purchaseItems } from "./purchases";
import { stageName } from "./Stage";
import { Photo, Tool, type Translate } from "./ui";

const searchIcon = <Search size={16} />;
const keys = ["category", "store", "carrier", "stage"] as const;

export function positionSorts(t: Translate, single: boolean) {
    return Object.entries({
        ...(!single
            ? {
                  date: t("Order date", "Дата заказа", "Дата замовлення"),
                  order: t("Order ID", "Номер закупки", "Номер закупівлі"),
                  store: t("Store", "Магазин", "Магазин"),
              }
            : {}),
        product: t("Component", "Компонент", "Компонент"),
        category: t("Category", "Категория", "Категорія"),
        seller: t("Seller", "Продавец", "Продавець"),
        uah: t("Unit price · UAH", "Цена за шт. · грн", "Ціна за шт. · грн"),
        foreign: t("Original price", "Исходная цена", "Початкова ціна"),
        quantity: t("Quantity", "Количество", "Кількість"),
        carrier: t("Carrier", "Перевозчик", "Перевізник"),
        tracking: t("Tracking number", "Трек-номер", "Трек-номер"),
    }).map(([value, label]) => ({ value, label }));
}
export function PurchaseItems({
    entries,
    parts,
    t,
    open,
    orderOnly,
    mode = "list",
}: {
    entries: Entry[];
    parts: Part[];
    t: Translate;
    orderOnly?: Entry;
    mode?: string;
    open: React.MouseEventHandler<HTMLButtonElement>;
}) {
    const initial = React.useMemo(
        () => (orderOnly ? { ...filters, sort: "product", desc: false } : filters),
        [orderOnly],
    );

    const [q, set] = React.useState(initial);
    const [size, setSize] = React.useState(25);
    const [page, go] = React.useState(1);
    const resize = React.useCallback((value: number) => {
        setSize(value);
        go(1);
    }, []);
    const items = React.useMemo(
        () => purchaseItems(orderOnly ? [orderOnly] : entries, parts),
        [entries, parts, orderOnly],
    );
    const rows = React.useMemo(() => filterItems(items, entries, q), [items, entries, q]);
    const groups = React.useMemo(() => (mode === "price" ? comparePrices(rows) : []), [mode, rows]);
    const count = mode === "price" ? groups.length : rows.length;
    const current = Math.min(page, Math.max(1, Math.ceil(count / size)));
    const patch = React.useCallback((changes: Partial<typeof filters>) => {
        set((old) => ({ ...old, ...changes }));
        go(1);
    }, []);
    const reset = React.useCallback(() => patch(initial), [patch, initial]);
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
            filterChoices(
                [...paths.keys()],
                items.map(({ part }) => part.category),
            ).map((value) => ({ value, label: categoryLabel(paths.get(value)) ?? value })),
            filterChoices(
                reference(entries, "stores"),
                items.map((x) => x.order.group),
            ),
            filterChoices(
                reference(entries, "carriers"),
                items.map((x) => x.line.delivery),
            ),
            filterChoices(
                purchaseStatuses(entries),
                items.map((x) => x.order.status),
            ).map((value) => ({
                value,
                label: stageName(entries, "purchases", value, t),
            })),
        ];
    }, [entries, items, t, paths]);
    const sorts = React.useMemo(() => positionSorts(t, !!orderOnly), [t, orderOnly]);
    const start = (current - 1) * size;
    const pageRows = rows.slice(start, current * size);
    const split = mode === "split";
    const [filtered, setFiltered] = React.useState(false);
    const toggle = React.useCallback(() => setFiltered((v) => !v), []);
    const field = (key: (typeof keys)[number]) => {
        const i = keys.indexOf(key);
        return (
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
        );
    };
    return (
        <Stack>
            <Group className="itemFilters" gap="xs">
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
                {!orderOnly && (
                    <>
                        {field("store")}
                        {field("stage")}
                    </>
                )}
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
                {!orderOnly && (
                    <Button variant="default" aria-expanded={filtered} onClick={toggle}>
                        {t("Filters", "Фильтры", "Фільтри")}
                    </Button>
                )}
            </Group>
            {filtered && !orderOnly && (
                <Group>
                    {field("category")}
                    {field("carrier")}
                    <Button variant="default" onClick={reset}>
                        {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
                    </Button>
                </Group>
            )}
            {mode === "price" && (
                <Group justify="space-between">
                    <h2>{t("Unit price", "Цена за штуку", "Ціна за штуку")}</h2>
                    <small>
                        {t("Components", "Компоненты", "Компоненти")} · {groups.length}
                    </small>
                </Group>
            )}
            {rows.length === 0 && (
                <p>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</p>
            )}
            {orderOnly ? (
                <OrderTable rows={pageRows} paths={paths} entries={entries} t={t} />
            ) : mode === "price" ? (
                groups.slice(start, current * size).map(({ part, offers, best }) => (
                    <div className="offers" key={part.id}>
                        <div className="identity">
                            <Photo p={part} thumbnail />
                            <span>
                                <b>{part.name}</b>
                                <small>
                                    {t("Total", "Всего", "Усього")} ·{" "}
                                    {offers.reduce((sum, o) => sum + o.line.quantity, 0)}{" "}
                                    {t("pcs", "шт.", "шт.")}
                                </small>
                            </span>
                        </div>
                        <div className="offerPrices">
                            {offers.map(({ order, index, unit }) => (
                                <button
                                    type="button"
                                    data-best={unit !== null && unit === best}
                                    key={order.id + "-" + index}
                                    value={order.id}
                                    onClick={open}
                                >
                                    <b>{order.group || order.name}</b> ·{" "}
                                    {unit === null ? "—" : (unit / 100).toFixed(2) + " ₴"}
                                    <small>
                                        {order.number || "#" + order.id} ·{" "}
                                        {order.lines[index].quantity} {t("pcs", "шт.", "шт.")} ·{" "}
                                        {stageName(entries, "purchases", order.status, t)}
                                    </small>
                                </button>
                            ))}
                        </div>
                    </div>
                ))
            ) : (
                <PositionBrowser
                    rows={pageRows}
                    split={split}
                    entries={entries}
                    t={t}
                    open={open}
                />
            )}
            {!orderOnly && (
                <Group justify="space-between">
                    <small>
                        {t("Items", "Позиции", "Позиції")} · {rows.length}
                    </small>
                    <b>
                        {t("Total", "Итого", "Разом")} ·{" "}
                        {(rows.reduce((sum, row) => sum + lineKopecks(row.line), 0) / 100).toFixed(
                            2,
                        )}{" "}
                        ₴
                    </b>
                </Group>
            )}
            <Pager page={current} count={count} size={size} go={go} resize={resize} t={t} />
        </Stack>
    );
}

function OrderTable({
    rows,
    paths,
    entries,
    t,
}: {
    rows: Item[];
    paths: Map<string, Entry[]>;
    entries: Entry[];
    t: Translate;
}) {
    return (
        <Table.ScrollContainer minWidth={900}>
            <Table className="orderTable" verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>{t("Component", "Компонент", "Компонент")}</Table.Th>
                        <Table.Th>
                            {t(
                                "Seller and delivery",
                                "Продавец и доставка",
                                "Продавець і доставка",
                            )}
                        </Table.Th>
                        <Table.Th>{t("Unit price", "Цена за шт.", "Ціна за шт.")}</Table.Th>
                        <Table.Th>{t("Quantity", "Количество", "Кількість")}</Table.Th>
                        <Table.Th>{t("Total", "Сумма", "Сума")}</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map(({ line, part, index }) => (
                        <Table.Tr key={index} className="orderLine">
                            <Table.Td>
                                <Group wrap="nowrap">
                                    <Photo p={part} />
                                    <div className="orderedPart">
                                        <b>{part.name}</b>
                                        <small>
                                            {categoryLabel(paths.get(part.category)) ??
                                                part.category}
                                        </small>
                                    </div>
                                    <Details part={part} t={t} entries={entries} />
                                </Group>
                            </Table.Td>
                            <Table.Td>
                                {[line.seller, line.delivery].filter(Boolean).join(" · ")}
                                <OrderLinks line={line} t={t} />
                            </Table.Td>
                            <Table.Td>
                                {(line.amount / 100).toFixed(2)} {line.currency}
                                {line.currency !== "UAH" && (
                                    <small>
                                        {(lineKopecks({ ...line, quantity: 1 }) / 100).toFixed(2)} ₴
                                    </small>
                                )}
                            </Table.Td>
                            <Table.Td>{line.quantity}</Table.Td>
                            <Table.Td>
                                <strong>{(lineKopecks(line) / 100).toFixed(2)} ₴</strong>
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}
