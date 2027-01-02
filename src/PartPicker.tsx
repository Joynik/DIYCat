import { Group, Pagination, ScrollArea, Select, TextInput } from "@mantine/core";
import { ChevronRight, Plus, Search } from "lucide-react";
import * as React from "react";

import { matches, type Part } from "./catalog";
import { categoryLabel, type Entry } from "./ledger";
import { pickerParts } from "./positions";
import { Photo, type Translate } from "./ui";

export function PartPicker({
    parts,
    paths,
    exclude,
    onPick,
    label,
    t,
}: {
    parts: Part[];
    paths: Map<string, Entry[]>;
    exclude: string;
    onPick: (value: string | null) => void;
    label: string;
    t: Translate;
}) {
    const [category, choose] = React.useState<string | null>(null);
    const categories = React.useMemo(
        () =>
            Array.from(
                new Set([...paths.keys(), ...parts.map((p) => p.category)].filter(Boolean)),
                (value) => ({ value, label: categoryLabel(paths.get(value)) ?? value }),
            ),
        [paths, parts],
    );
    const choices = React.useMemo(
        () =>
            pickerParts(
                parts,
                paths,
                category ?? "",
                new Set(exclude.split(",").filter(Boolean).map(Number)),
            ),
        [parts, paths, category, exclude],
    );
    const pick = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => onPick(event.currentTarget.value),
        [onPick],
    );
    const filter = (
        <Select
            searchable
            clearable
            aria-label={t("Category", "Категория", "Категорія")}
            placeholder={t("All branches", "Все ветки", "Усі гілки")}
            data={categories}
            limit={60}
            value={category}
            onChange={choose}
        />
    );
    return (
        <PartSearch key={category ?? ""} parts={choices} t={t} label={label} choosePart={pick}>
            {filter}
        </PartSearch>
    );
}

const pageSize = 30;
const icon = <Search size={16} />;
export function PartSearch({
    parts,
    t,
    label,
    choosePart,
    children,
}: {
    parts: Part[];
    t: Translate;
    label: string;
    choosePart: React.MouseEventHandler<HTMLButtonElement>;
    children?: React.ReactNode;
}) {
    const [query, set] = React.useState("");
    const [page, select] = React.useState(1);
    const change = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        set(e.currentTarget.value);
        select(1);
    }, []);
    const rows = React.useMemo(() => {
        const q = query.trim();
        return q
            ? parts.filter(
                  (p) => matches(p, q, [], false) || "#" + p.id === q || String(p.stock) === q,
              )
            : parts;
    }, [parts, query]);
    const total = Math.ceil(rows.length / pageSize);
    const start = (Math.min(page, total || 1) - 1) * pageSize;
    const top = React.useRef<HTMLDivElement>(null);
    const enter = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter" || e.key === "ArrowDown") {
            e.preventDefault();
            const first = top.current?.querySelector("button");
            if (e.key === "Enter") {
                first?.click();
            } else {
                first?.focus();
            }
        }
    }, []);
    return (
        <>
            <Group grow>
                <TextInput
                    data-autofocus
                    aria-label={label}
                    leftSection={icon}
                    placeholder={t(
                        "Name, article or bin",
                        "Название, артикул или ячейка",
                        "Назва, артикул або комірка",
                    )}
                    value={query}
                    onChange={change}
                    onKeyDown={enter}
                />
                {children}
            </Group>
            {!rows.length && <p>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</p>}
            <ScrollArea.Autosize mah={320} key={query + "-" + page} offsetScrollbars>
                <div ref={top}>
                    {rows.slice(start, start + pageSize).map((p) => (
                        <button
                            type="button"
                            className={children ? "dashRow pickMatch" : "dashRow searchMatch"}
                            key={p.id}
                            value={p.id}
                            onClick={choosePart}
                        >
                            <Photo p={p} thumbnail />
                            <span>{p.name}</span>
                            <small>{p.location}</small>
                            <b>
                                {p.stock} {t("pcs", "шт.", "шт.")}
                            </b>
                            {children ? <Plus size={16} /> : <ChevronRight size={16} />}
                        </button>
                    ))}
                </div>
            </ScrollArea.Autosize>
            {total > 1 && (
                <Pagination
                    mt="sm"
                    size="sm"
                    total={total}
                    value={Math.min(page, total)}
                    onChange={select}
                />
            )}
        </>
    );
}
