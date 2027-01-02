import { Button, Group, Modal, ScrollArea, Stack, Table } from "@mantine/core";
import { ChevronDown, ChevronRight, Eye, PenLine } from "lucide-react";
import * as React from "react";

import { partIndex } from "./catalog";
import { dialogTitle } from "./DialogTitle";
import { type Entry, lineKopecks, projectStock, total } from "./ledger";
import { displayLines } from "./positions";
import { type AskRemoval, RemoveButton } from "./RemovalDialog";
import { Stage, stageName } from "./Stage";
import { Photo, Picture, Tool, type Translate } from "./ui";
import type { WorkspaceProps } from "./Workspace";

type Props = Pick<WorkspaceProps, "t" | "entries" | "parts" | "askRemoval"> & {
    rows: Entry[];
    open: React.ReactEventHandler<HTMLButtonElement>;
};
export function JournalTable({ rows, parts, entries, t, open, askRemoval }: Props) {
    const [expanded, set] = React.useState<number | null>(null);
    const toggle = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
        const id = Number(event.currentTarget.value);
        set((old) => (old === id ? null : id));
    }, []);
    const byId = partIndex(parts);
    const projects = React.useMemo(
        () =>
            new Map(
                entries.filter((row) => row.kind === "project").map((row) => [row.id, row.name]),
            ),
        [entries],
    );
    const expense = rows[0]?.kind === "expense",
        purchase = rows[0]?.kind === "purchase";
    const project = t("Project", "Проект", "Проєкт"),
        date = t("Date", "Дата", "Дата"),
        items = t("Items", "Позиции", "Позиції"),
        status = t("Status", "Статус", "Статус");
    const columns = expense
        ? [
              date,
              project,
              t("Note", "Примечание", "Примітка"),
              items,
              t("Written off", "Списано", "Списано"),
          ]
        : purchase
          ? [
                t("Order", "Заказ", "Замовлення"),
                t("Store", "Магазин", "Магазин"),
                t("Delivery", "Доставка", "Доставка"),
                status,
                items,
                t("Total", "Сумма", "Сума"),
            ]
          : [
                project,
                t("Group", "Группа", "Група"),
                status,
                t("In stock", "В наличии", "У наявності"),
                date,
            ];
    return (
        <ScrollArea className="journalTable" type="auto">
            <Table stickyHeader verticalSpacing="sm">
                <Table.Thead>
                    <Table.Tr>
                        {columns.map((label) => (
                            <Table.Th key={label}>{label}</Table.Th>
                        ))}
                        <Table.Th>{t("Actions", "Действия", "Дії")}</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map((row) => {
                        const active = expanded === row.id;
                        const Arrow = active ? ChevronDown : ChevronRight;
                        const count = row.lines.reduce((sum, line) => sum + line.quantity, 0);
                        const stock = !purchase && !expense ? projectStock(row, byId) : null;
                        const first = row.lines[0];
                        const cover = byId.get(first?.component);
                        return (
                            <React.Fragment key={row.id}>
                                <Table.Tr data-on={active}>
                                    <Table.Td>
                                        <button
                                            className="identity"
                                            type="button"
                                            value={row.id}
                                            onClick={toggle}
                                            aria-expanded={active}
                                        >
                                            <Arrow size={16} />
                                            {stock && row.photos[0] && (
                                                <Picture
                                                    className="photo"
                                                    src={row.photos[0]}
                                                    crop={row.crops?.[0]}
                                                    thumbnail
                                                    alt=""
                                                />
                                            )}
                                            {stock && !row.photos[0] && cover && (
                                                <Photo p={cover} thumbnail />
                                            )}
                                            <b>
                                                {expense
                                                    ? row.date
                                                    : purchase
                                                      ? row.number || row.name
                                                      : row.name}
                                                {purchase && <small>{row.date}</small>}
                                            </b>
                                        </button>
                                    </Table.Td>
                                    <Table.Td>
                                        {expense
                                            ? projects.get(row.project ?? 0)
                                            : row.group || (purchase ? row.name : "—")}
                                    </Table.Td>
                                    {purchase && (
                                        <Table.Td>
                                            {first?.delivery || "—"}
                                            <small>{first?.tracking}</small>
                                        </Table.Td>
                                    )}
                                    <Table.Td>
                                        {expense ? (
                                            row.name
                                        ) : (
                                            <Stage
                                                entries={entries}
                                                kind={purchase ? "purchases" : "projects"}
                                                value={row.status}
                                                t={t}
                                            />
                                        )}
                                    </Table.Td>
                                    <Table.Td>
                                        {stock ? (
                                            <Group gap="xs">
                                                {stock.ready} / {stock.count}
                                                <progress
                                                    data-short={stock.ready < stock.count}
                                                    value={stock.ready}
                                                    max={stock.count || 1}
                                                />
                                            </Group>
                                        ) : (
                                            row.lines.length
                                        )}
                                    </Table.Td>
                                    <Table.Td>
                                        <b>
                                            {purchase
                                                ? total(row).toFixed(2) + " ₴"
                                                : expense
                                                  ? count + " " + t("pcs", "шт.", "шт.")
                                                  : row.date ||
                                                    (row.updatedAt
                                                        ? new Date(
                                                              row.updatedAt * 1000,
                                                          ).toLocaleDateString()
                                                        : "—")}
                                        </b>
                                    </Table.Td>
                                    <Table.Td>
                                        <Group gap="xs" wrap="nowrap">
                                            <button
                                                className="journalEdit"
                                                aria-label={
                                                    t("Edit", "Изменить", "Змінити") +
                                                    " · " +
                                                    row.name
                                                }
                                                onClick={open}
                                                value={row.id}
                                            >
                                                <PenLine size={16} />
                                            </button>
                                            {row.kind === "project" && (
                                                <ProjectSummary
                                                    row={row}
                                                    t={t}
                                                    entries={entries}
                                                    ask={askRemoval}
                                                />
                                            )}
                                            <RemoveButton t={t} record={row} ask={askRemoval} />
                                        </Group>
                                    </Table.Td>
                                </Table.Tr>
                                {active && (
                                    <Table.Tr>
                                        <Table.Td colSpan={columns.length + 1}>
                                            <div className="journalLines" data-project={!!stock}>
                                                {displayLines(row.lines).map(({ line, key }) => {
                                                    const part = byId.get(line.component);
                                                    const shortage =
                                                        line.quantity - (part?.stock ?? 0);
                                                    return (
                                                        <div className="identity" key={key}>
                                                            {part && <Photo p={part} thumbnail />}
                                                            <b>
                                                                {part?.name ?? "#" + line.component}
                                                            </b>
                                                            <small>
                                                                {purchase
                                                                    ? line.seller
                                                                    : part?.location}
                                                            </small>
                                                            <span>
                                                                {line.quantity}{" "}
                                                                {purchase &&
                                                                    " × " +
                                                                        (line.amount / 100).toFixed(
                                                                            2,
                                                                        ) +
                                                                        " " +
                                                                        line.currency}
                                                            </span>
                                                            {purchase && (
                                                                <b>
                                                                    {(
                                                                        lineKopecks(line) / 100
                                                                    ).toFixed(2)}{" "}
                                                                    ₴
                                                                </b>
                                                            )}
                                                            {stock && (
                                                                <strong data-empty={shortage > 0}>
                                                                    {shortage > 0
                                                                        ? "−" + shortage
                                                                        : "✓"}
                                                                </strong>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            {row.notes && <p>{row.notes}</p>}
                                        </Table.Td>
                                    </Table.Tr>
                                )}
                            </React.Fragment>
                        );
                    })}
                </Table.Tbody>
            </Table>
        </ScrollArea>
    );
}

function ProjectSummary({
    row,
    entries,
    ask,
    t,
}: {
    row: Entry;
    entries: Entry[];
    ask: AskRemoval;
    t: Translate;
}) {
    const [opened, setOpened] = React.useState(false);
    const open = React.useCallback(() => setOpened(true), []);
    const close = React.useCallback(() => setOpened(false), []);
    const remove = React.useCallback(() => {
        close();
        ask(row);
    }, [ask, close, row]);
    return (
        <>
            <Tool
                label={t("View details", "Подробнее", "Докладніше") + " · " + row.name}
                icon={Eye}
                click={open}
            />
            {opened && (
                <Modal
                    centered
                    opened
                    size={520}
                    padding="lg"
                    onClose={close}
                    title={dialogTitle(
                        "project",
                        row.name,
                        [row.group, stageName(entries, "projects", row.status, t)]
                            .filter(Boolean)
                            .join(" · "),
                    )}
                >
                    <Stack gap="xl">
                        <div className="summaryValue">
                            {t("Project date", "Дата проекта", "Дата проєкту")} · {row.date || "—"}
                        </div>
                        <Group justify="end" gap="sm" className="dialogActions">
                            <Button variant="default" onClick={close}>
                                {t("Cancel", "Отмена", "Скасувати")}
                            </Button>
                            <Button onClick={remove}>
                                {t("Delete project", "Удалить проект", "Видалити проєкт")}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
        </>
    );
}
