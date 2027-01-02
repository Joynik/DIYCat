import { Button, Group, ScrollArea, Stack, Table } from "@mantine/core";
import { ChevronRight } from "lucide-react";
import * as React from "react";

import { Details, OrderLinks } from "./Details";
import { type Entry, lineKopecks } from "./ledger";
import type { Item } from "./purchases";
import { Stage } from "./Stage";
import { Photo, type Translate } from "./ui";

function key(item: Item) {
    return item.order.id + "-" + item.index;
}
function price(item: Item, unit = false) {
    return (lineKopecks(unit ? { ...item.line, quantity: 1 } : item.line) / 100).toFixed(2) + " ₴";
}
type Props = {
    rows: Item[];
    split: boolean;
    entries: Entry[];
    t: Translate;
    open: React.MouseEventHandler<HTMLButtonElement>;
};
export function PositionBrowser({ rows, split, entries, t, open }: Props) {
    const [selection, select] = React.useState("");
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => select(e.currentTarget.value),
        [],
    );
    const item = rows.find((row) => key(row) === selection) ?? rows[0];
    const [expanded, expand] = React.useState("");
    const toggle = React.useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
        const id = e.currentTarget.value;
        expand((old) => (old === id ? "" : id));
    }, []);
    const unit = t("Unit price", "Цена за шт.", "Ціна за шт.");
    const count = t("Quantity", "Кол-во", "Кількість");
    const sum = t("Total", "Сумма", "Сума");
    const store = t("Store", "Магазин", "Магазин");
    const orderLabel = t("Order", "Заказ", "Замовлення");
    const stage = (row: Item) => (
        <Stage entries={entries} kind="purchases" value={row.order.status} t={t} />
    );
    const actions = (row: Item) => (
        <Group>
            <Details part={row.part} button entries={entries} t={t} />
            <OrderLinks line={row.line} t={t} />
            <Button ml="auto" value={row.order.id} onClick={open}>
                {t("Open order", "Открыть заказ", "Відкрити замовлення")}
            </Button>
        </Group>
    );
    if (!item) {
        return null;
    }
    if (split) {
        const { order, part, line } = item;
        return (
            <div className="journalPreview">
                <ScrollArea className="previewRail" type="auto">
                    {rows.map((row) => (
                        <button
                            key={key(row)}
                            aria-pressed={row === item}
                            value={key(row)}
                            onClick={choose}
                        >
                            <Photo p={row.part} thumbnail />
                            <span>
                                <b>{row.part.name}</b>
                                <small>
                                    {row.order.group || row.order.name} · {row.order.number}
                                </small>
                            </span>
                            <span>
                                <b>{price(row, true)}</b>
                                <small>
                                    {row.line.quantity} {t("pcs", "шт.", "шт.")}
                                </small>
                            </span>
                        </button>
                    ))}
                </ScrollArea>
                <Stack className="positionSummary">
                    <Group>
                        <Photo p={part} />
                        <div>
                            <h2>{part.name}</h2>
                            <small>{part.category}</small>
                            {stage(item)}
                        </div>
                    </Group>
                    <dl>
                        {[
                            [orderLabel, [order.number || order.name, order.date].join(" · ")],
                            [store, order.group || order.name],
                            [
                                t("Delivery", "Доставка", "Доставка"),
                                [line.delivery, line.tracking].filter(Boolean).join(" · "),
                            ],
                            [unit, price(item, true)],
                            [count, line.quantity],
                            [sum, price(item)],
                        ].map(([k, v]) => (
                            <div key={k}>
                                <dt>{k}</dt>
                                <dd>{v || "—"}</dd>
                            </div>
                        ))}
                    </dl>
                    {actions(item)}
                </Stack>
            </div>
        );
    }
    return (
        <Table.ScrollContainer minWidth={710}>
            <Table className="positionJournal">
                <Table.Thead>
                    <Table.Tr>
                        {[
                            t("Component", "Компонент", "Компонент"),
                            t("Order and store", "Заказ и магазин", "Замовлення й магазин"),
                            t("Status", "Статус", "Статус"),
                            count,
                            unit,
                            sum,
                        ].map((label) => (
                            <Table.Th key={label}>{label}</Table.Th>
                        ))}
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map((row) => {
                        const { order, part, line } = row;
                        const id = key(row);
                        const active = expanded === id;
                        return (
                            <React.Fragment key={id}>
                                <Table.Tr data-on={active}>
                                    <Table.Td>
                                        <button
                                            className="identity"
                                            value={id}
                                            onClick={toggle}
                                            aria-expanded={active}
                                        >
                                            <Photo p={part} thumbnail />
                                            <b>{part.name}</b>
                                        </button>
                                    </Table.Td>
                                    <Table.Td>
                                        {order.group || order.name}
                                        <small>
                                            {order.number || "#" + order.id} · {order.date}
                                        </small>
                                    </Table.Td>
                                    <Table.Td>{stage(row)}</Table.Td>
                                    <Table.Td>{line.quantity}</Table.Td>
                                    <Table.Td>{price(row, true)}</Table.Td>
                                    <Table.Td>
                                        <button
                                            className="identity"
                                            value={id}
                                            aria-expanded={active}
                                            onClick={toggle}
                                        >
                                            <b>{price(row)}</b>
                                            <ChevronRight size={16} />
                                        </button>
                                    </Table.Td>
                                </Table.Tr>
                                {active && (
                                    <Table.Tr>
                                        <Table.Td colSpan={6}>
                                            <Stack>
                                                <small>
                                                    {[
                                                        part.category,
                                                        line.seller,
                                                        line.delivery,
                                                        line.tracking,
                                                        (line.amount / 100).toFixed(2) +
                                                            " " +
                                                            line.currency,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" · ")}
                                                </small>
                                                {actions(row)}
                                            </Stack>
                                        </Table.Td>
                                    </Table.Tr>
                                )}
                            </React.Fragment>
                        );
                    })}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}
