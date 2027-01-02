import { Button, Group, Modal } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import {
    ArrowUpRight,
    Boxes,
    ChevronRight,
    Layers,
    Microchip,
    Search,
    ShoppingCart,
} from "lucide-react";
import * as React from "react";

import { partIndex } from "./catalog";
import { inventory, overview, projectStock, total } from "./ledger";
import { PartSearch } from "./PartPicker";
import { Stage } from "./Stage";
import { Photo, Picture } from "./ui";

function barStyle(flex: number) {
    return { flex };
}
const searchIcon = <Search size={16} />;
export function Dashboard({
    dashboard,
    go,
    open,
    parts,
    labels,
    entries,
    focusPart,
    t,
}: Pick<
    import("./Workspace").WorkspaceProps,
    "parts" | "entries" | "labels" | "focusPart" | "t"
> & {
    go: React.MouseEventHandler<HTMLButtonElement>;
    open: React.MouseEventHandler<HTMLButtonElement>;
    dashboard: ReturnType<typeof overview> & ReturnType<typeof inventory>;
}) {
    const showPart = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) =>
            focusPart(Number(event.currentTarget.value)),
        [focusPart],
    );
    const [search, setSearch] = React.useState(false);
    const index = partIndex(parts);
    const startSearch = React.useCallback(() => setSearch(true), []);
    useHotkeys([["mod+k", startSearch]], []);
    const endSearch = React.useCallback(() => setSearch(false), []);
    const jump = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            setSearch(false);
            showPart(e);
        },
        [showPart],
    );
    const find = t("Find a component", "Найти компонент", "Знайти компонент");
    const waiting = t("Awaiting receipt", "Ожидают получения", "Очікують отримання");
    const working = t("In progress", "В работе", "У роботі");
    const empty = t("No records", "Нет записей", "Немає записів");
    const heading = (name: string, to: number) => (
        <button className="dashHeading" value={to} onClick={go}>
            {name}
            {to === 3 && (
                <small>
                    {t(
                        "Availability by item",
                        "Комплектность по позициям",
                        "Комплектність за позиціями",
                    )}
                </small>
            )}
            <ChevronRight size={17} />
        </button>
    );
    return (
        <>
            <Group justify="space-between">
                <h1>{labels[0]}</h1>
                <Button
                    className="dashSearch"
                    variant="default"
                    leftSection={searchIcon}
                    onClick={startSearch}
                    aria-label={find}
                >
                    {find}
                    <span>⌘ K</span>
                </Button>
            </Group>
            <Modal centered size={604} opened={search} title={find} onClose={endSearch}>
                {search && <PartSearch parts={parts} t={t} label={find} choosePart={jump} />}
                <Button variant="default" mt="md" value={1} onClick={go}>
                    {t("All components", "Все компоненты", "Усі компоненти")}
                </Button>
            </Modal>
            <div className="metrics">
                {(
                    [
                        [
                            Microchip,
                            labels[1],
                            parts.length,
                            1,
                            dashboard.activeCards + " " + t("active", "активных", "активних"),
                        ],
                        [
                            Boxes,
                            t("Units in stock", "На складе", "На складі"),
                            dashboard.units.toLocaleString(),
                            1,
                            t("pcs", "шт.", "шт."),
                        ],
                        [
                            Layers,
                            t("Projects in progress", "Проекты в работе", "Проєкти в роботі"),
                            dashboard.working.length,
                            3,
                            "/ " + dashboard.projects,
                        ],
                        [
                            ShoppingCart,
                            waiting,
                            dashboard.pending,
                            4,
                            dashboard.pendingTotal.toFixed(2) + " ₴",
                        ],
                    ] as const
                ).map(([Icon, label, value, to, caption]) => (
                    <button key={label} value={to} onClick={go}>
                        <Icon size={19} />
                        {label}
                        <ArrowUpRight size={16} />
                        <strong>
                            {value} <small>{caption}</small>
                        </strong>
                    </button>
                ))}
            </div>
            <div className="dashGrid">
                <section>
                    {heading(
                        t("Pending orders", "Заказы в ожидании", "Замовлення в очікуванні"),
                        4,
                    )}
                    {dashboard.recent.map((row) => (
                        <button key={row.id} value={row.id} className="dashRow" onClick={open}>
                            <span>
                                {row.group || row.name}
                                <small>{[row.number, row.date].filter(Boolean).join(" · ")}</small>
                            </span>
                            <Stage entries={entries} kind="purchases" value={row.status} t={t} />
                            <b>{total(row).toFixed(2)} ₴</b>
                        </button>
                    ))}
                    {!dashboard.pending && <small>{empty}</small>}
                </section>
                <section>
                    {heading(t("Inventory", "Склад", "Склад"), 1)}
                    <div className="inventoryBar" aria-hidden>
                        {(["available", "low", "empty"] as const).map((key) => {
                            const style = barStyle(dashboard[key]);
                            return <span key={key} style={style} />;
                        })}
                    </div>
                    <Group className="inventoryLegend" justify="space-between" gap="xs">
                        <span>
                            {t("In stock", "В норме", "У нормі")} · {dashboard.available}
                        </span>
                        <span>
                            {t("Low", "Мало", "Мало")} · {dashboard.low}
                        </span>
                        <span>
                            {t("Out of stock", "Нет в наличии", "Немає в наявності")} ·{" "}
                            {dashboard.empty}
                        </span>
                    </Group>
                    {dashboard.shortage.slice(0, 3).map((p) => (
                        <button className="dashRow" key={p.id} value={p.id} onClick={showPart}>
                            <Photo p={p} thumbnail />
                            <span>
                                {p.name}
                                <small>{p.location}</small>
                            </span>
                            <b className="stockFlag" data-empty={!p.stock}>
                                {p.stock
                                    ? t("Left", "Осталось", "Залишилось") +
                                      " " +
                                      p.stock +
                                      " " +
                                      t("pcs", "шт.", "шт.")
                                    : t("Out of stock", "Нет в наличии", "Немає в наявності")}
                            </b>
                        </button>
                    ))}
                </section>
            </div>
            {heading(labels[3], 3)}
            <div className="dashGrid projectGrid">
                {(
                    [
                        [working, dashboard.working],
                        [t("Planned", "В планах", "Заплановано"), dashboard.planned],
                    ] as const
                ).map(([name, rows]) => (
                    <section key={name}>
                        <b>
                            {name}
                            <small>{rows.length}</small>
                        </b>
                        {!rows.length && <p>{empty}</p>}
                        {rows.slice(0, 3).map((row) => {
                            const { count, ready } = projectStock(row, index);
                            return (
                                <button
                                    className="dashRow"
                                    key={row.id}
                                    value={row.id}
                                    onClick={open}
                                >
                                    {row.photos[0] ? (
                                        <Picture
                                            className="photo"
                                            src={row.photos[0]}
                                            crop={row.crops?.[0]}
                                            alt={row.name}
                                            thumbnail
                                        />
                                    ) : (
                                        <Layers size={18} />
                                    )}
                                    <span>
                                        {row.name}
                                        <small>{row.group}</small>
                                    </span>
                                    <progress
                                        data-short={ready < count}
                                        value={ready}
                                        max={count || 1}
                                    />
                                    <b>
                                        {ready} / {count}
                                    </b>
                                </button>
                            );
                        })}
                    </section>
                ))}
            </div>
        </>
    );
}
