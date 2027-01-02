import { Button, Group, ScrollArea, Stack } from "@mantine/core";
import { Check, Folder } from "lucide-react";
import * as React from "react";

import { CardDialog } from "./CardDialog";
import { partIndex } from "./catalog";
import { Details } from "./Details";
import { delta, type Entry, lineKopecks, projectStock, receiptStages } from "./ledger";
import { LibraryIdentity } from "./libraryIdentity";
import { displayLines } from "./positions";
import { ProjectHistory } from "./ProjectHistory";
import { PurchaseItems } from "./PurchaseItems";
import { orderTotal, type Rates } from "./rates";
import { ReceiptDialog } from "./ReceiptDialog";
import { RemoveButton } from "./RemovalDialog";
import { Stage } from "./Stage";
import { Photo, Picture } from "./ui";
import type { WorkspaceProps } from "./Workspace";

type Props = Pick<WorkspaceProps, "t" | "entries" | "parts" | "askRemoval" | "prefs"> &
    Partial<Pick<WorkspaceProps, "editing" | "save">> & {
        rows: Entry[];
        item: Entry;
        choose: React.MouseEventHandler<HTMLButtonElement>;
        open: React.ReactEventHandler<HTMLButtonElement>;
        rates: Rates | null;
        prepare?: (entry: Entry, kind: "expense" | "purchase") => void;
        renderComposition?: (entry: Entry, finish: () => void) => React.ReactNode;
    };
function units(row: Entry) {
    return row.lines.reduce((n, line) => n + line.quantity, 0);
}
export function JournalPreview({
    item,
    rows,
    choose,
    open,
    parts,
    entries,
    t,
    askRemoval,
    prefs,
    rates,
    prepare,
    save,
    editing,
    renderComposition,
}: Props) {
    const purchase = item.kind === "purchase",
        project = item.kind === "project",
        expense = item.kind === "expense";
    const byId = React.useMemo(() => partIndex(parts), [parts]);
    const projectNames = React.useMemo(
        () => new Map(entries.filter((e) => e.kind === "project").map((e) => [e.id, e.name])),
        [entries],
    );
    const library = React.useContext(LibraryIdentity);
    const stock = React.useMemo(
        () => (project ? projectStock(item, byId) : null),
        [project, item, byId],
    );
    const shortages = React.useMemo(
        () => new Map(stock?.missing.map((line) => [line.component, line])),
        [stock],
    );
    const [detail, show] = React.useState(false);
    const [receiving, receive] = React.useState<Entry | null>(null);
    const [busy, setBusy] = React.useState(false);
    const openDetail = React.useCallback(() => show(true), []);
    const closeDetail = React.useCallback(() => show(false), []);
    const order = React.useCallback(() => prepare?.(item, "purchase"), [prepare, item]);
    const consume = React.useCallback(() => prepare?.(item, "expense"), [prepare, item]);
    const start = React.useCallback(
        () => receive(Object.assign({}, item, { status: "received" })),
        [item],
    );
    const cancel = React.useCallback(() => receive(null), []);
    const proceed = React.useCallback(async () => {
        if (!save || busy || !receiving) {
            return;
        }

        setBusy(true);
        try {
            if (await save(receiving)) {
                receive(null);
                show(false);
            }
        } finally {
            setBusy(false);
        }
    }, [save, busy, receiving]);
    const stage = (row: Entry) => (
        <Stage
            entries={entries}
            kind={purchase ? "purchases" : "projects"}
            value={row.status}
            t={t}
        />
    );
    const pcs = t("pcs", "шт.", "шт.");
    const heading = purchase ? item.group || item.name : item.name;
    const edit = (
        <Button variant="default" value={item.id} onClick={open}>
            {t("Edit", "Изменить", "Змінити")}
        </Button>
    );
    const remove = <RemoveButton record={item} ask={askRemoval} t={t} />;
    const receiveButton = purchase &&
        !delta(item, receiptStages(entries)) &&
        item.lines.length > 0 && (
            <Button onClick={start}>
                {t("Receive order", "Отметить получение", "Відзначити отримання")}
            </Button>
        );
    const lines = (
        <div className="previewLines" data-project={project}>
            {project && (
                <div className="lineHead">
                    <span>{t("Component", "Компонент", "Компонент")}</span>
                    <span>{t("Location", "Ячейка", "Комірка")}</span>
                    <span>{t("Need", "Нужно", "Потрібно")}</span>
                    <span>{t("Stock", "Есть", "Є")}</span>
                    <span>{t("Short", "Дефицит", "Дефіцит")}</span>
                </div>
            )}
            {displayLines(item.lines).map(({ line, key }) => {
                const part = byId.get(line.component);
                const missing = shortages.get(line.component);
                return (
                    <div key={key}>
                        <span className="identity">
                            {part && <Photo p={part} thumbnail />}
                            <span>
                                <b>{part?.name ?? "#" + line.component}</b>
                                {!project && (
                                    <small>
                                        {purchase
                                            ? line.quantity +
                                              " × " +
                                              (line.amount / 100).toFixed(2) +
                                              " " +
                                              line.currency
                                            : part?.location}
                                    </small>
                                )}
                            </span>
                        </span>
                        {project ? (
                            <>
                                <span>{part?.location || "—"}</span>
                                <b>{line.quantity}</b>
                                <span>{part?.stock ?? 0}</span>
                                {missing ? (
                                    <strong>
                                        {missing.quantity} {pcs}
                                    </strong>
                                ) : (
                                    <Check size={17} />
                                )}
                            </>
                        ) : (
                            <b>
                                {purchase
                                    ? (lineKopecks(line) / 100).toFixed(2) + " ₴"
                                    : line.quantity + " " + pcs}
                            </b>
                        )}
                    </div>
                );
            })}
        </div>
    );
    return (
        <div className="journalPreview" data-kind={item.kind}>
            <ScrollArea type="auto" className="previewRail">
                {rows.map((row) => {
                    const part = byId.get(row.lines[0]?.component);
                    return (
                        <button
                            key={row.id}
                            value={row.id}
                            onClick={choose}
                            aria-pressed={item === row}
                        >
                            {project &&
                                (row.photos[0] ? (
                                    <Picture
                                        className="photo"
                                        src={row.photos[0]}
                                        crop={row.crops?.[0]}
                                        thumbnail
                                        alt=""
                                    />
                                ) : part ? (
                                    <Photo p={part} thumbnail />
                                ) : (
                                    <Folder />
                                ))}
                            <span>
                                <b>{purchase ? row.group || row.name : row.name}</b>
                                {project ? (
                                    stage(row)
                                ) : (
                                    <small>
                                        {purchase ? row.number : projectNames.get(row.project ?? 0)}{" "}
                                        · {row.date}
                                    </small>
                                )}
                            </span>
                            <span>
                                {purchase ? (
                                    <>
                                        <b>{orderTotal(row, prefs, rates)}</b>
                                        {stage(row)}
                                    </>
                                ) : expense ? (
                                    <b>
                                        {units(row)} {pcs}
                                    </b>
                                ) : (
                                    <small>{row.date}</small>
                                )}
                            </span>
                        </button>
                    );
                })}
            </ScrollArea>
            <ScrollArea type="auto" className="previewBody" key={item.id}>
                <Stack gap="lg">
                    <Group justify="space-between">
                        <div>
                            <small>
                                {[
                                    expense
                                        ? projectNames.get(item.project ?? 0)
                                        : purchase
                                          ? item.number
                                          : item.group,
                                    item.date,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </small>
                            <h2>{heading}</h2>
                        </div>
                        {project ? (
                            <Group>
                                <Details
                                    button
                                    project={item}
                                    openProject={open}
                                    onEditing={editing}
                                    projectEditor={renderComposition}
                                    parts={parts}
                                    entries={entries}
                                    t={t}
                                />
                                {edit}
                            </Group>
                        ) : purchase ? (
                            stage(item)
                        ) : (
                            <b>
                                {units(item)} {pcs}
                            </b>
                        )}
                    </Group>
                    {item.notes && <p>{item.notes}</p>}
                    {stock && (
                        <div className="previewProgress">
                            <Group justify="space-between">
                                <h3>{t("Project parts", "Состав проекта", "Склад проєкту")}</h3>
                                <small>
                                    {stock.ready} / {stock.count}{" "}
                                    {t("in stock", "в наличии", "в наявності")}
                                </small>
                            </Group>
                            <progress value={stock.ready} max={stock.count || 1} />
                        </div>
                    )}
                    {purchase && (
                        <Group justify="space-between">
                            <span>{item.lines[0]?.delivery}</span>
                            <span>{item.lines[0]?.tracking}</span>
                        </Group>
                    )}
                    {lines}
                    {purchase && (
                        <Group justify="space-between">
                            <b>{t("Total", "Итого", "Разом")}</b>
                            <h2>{orderTotal(item, prefs, rates)}</h2>
                        </Group>
                    )}
                    <Group>
                        {project && library && (
                            <ProjectHistory
                                key={item.id + "-" + item.revision}
                                project={item}
                                entries={entries}
                                t={t}
                            />
                        )}
                        {stock && stock.count > 0 && (
                            <>
                                {stock.missing.length > 0 && (
                                    <Button variant="default" onClick={order}>
                                        {t("Create order", "Создать закупку", "Створити закупівлю")}
                                    </Button>
                                )}
                                <Button
                                    variant="default"
                                    disabled={!!stock.missing.length}
                                    onClick={consume}
                                >
                                    {t("Write off parts", "Списать детали", "Списати деталі")}
                                </Button>
                            </>
                        )}
                        {!project && (
                            <>
                                {edit}
                                <Button variant="default" onClick={openDetail}>
                                    {t("Details", "Подробнее", "Докладніше")}
                                </Button>
                            </>
                        )}
                        <span className="spacer" />
                        {receiveButton}
                        {remove}
                    </Group>
                </Stack>
            </ScrollArea>
            {detail && (
                <CardDialog
                    opened
                    centered
                    onClose={closeDetail}
                    title={
                        purchase && item.number
                            ? t("Order", "Заказ", "Замовлення") + " " + item.number
                            : item.name
                    }
                    size={740}
                    closeOnEscape={!receiving}
                    trapFocus={!receiving}
                >
                    <Stack>
                        <small>
                            {[
                                expense ? projectNames.get(item.project ?? 0) : null,
                                item.date,
                                item.notes,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </small>
                        {purchase && (
                            <Group justify="space-between">
                                <b>{heading}</b>
                                {stage(item)}
                                <b>{orderTotal(item, prefs, rates)}</b>
                            </Group>
                        )}
                        <Group justify="space-between">
                            <b>
                                {purchase
                                    ? t("Order items", "Позиции заказа", "Позиції замовлення")
                                    : t("Components", "Компоненты", "Компоненти")}
                            </b>
                            {expense && (
                                <b>
                                    {units(item)} {pcs}
                                </b>
                            )}
                        </Group>
                        {lines}
                        {purchase && (
                            <details>
                                <summary>
                                    {t("Prices and delivery", "Цены и доставка", "Ціни й доставка")}
                                </summary>
                                <PurchaseItems
                                    orderOnly={item}
                                    entries={entries}
                                    parts={parts}
                                    open={open}
                                    t={t}
                                />
                            </details>
                        )}
                        <Group>
                            {remove}
                            <span className="spacer" />
                            <Button variant="default" onClick={closeDetail}>
                                {t("Close", "Закрыть", "Закрити")}
                            </Button>
                            {receiveButton}
                            {edit}
                        </Group>
                    </Stack>
                </CardDialog>
            )}
            {receiving && (
                <ReceiptDialog
                    pending={receiving}
                    parts={parts}
                    t={t}
                    abort={cancel}
                    proceed={proceed}
                    busy={busy}
                />
            )}
        </div>
    );
}
