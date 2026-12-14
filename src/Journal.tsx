import { Button, Group, Select, Stack, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import * as React from "react";

import {
    type Entry,
    journalDefaults,
    journalRows,
    type Kind,
    reference,
    statusOptions,
} from "./ledger";
import { Pager } from "./Pager";
import { Stage, stageName } from "./Stage";
import { Tool, type Translate } from "./ui";

const unique = (values: string[]) => {
    const result = Array.from(new Set(values.filter(Boolean)));
    result.sort();
    return result;
};
export function useJournal(
    entries: Entry[],
    rows: Entry[],
    kind: Kind,
    t: Translate,
    active: boolean,
) {
    const category = kind === "category";
    const purchase = kind === "purchase",
        listing = kind === "project";
    const [q, set] = React.useState(() => journalDefaults(kind));
    const projects = React.useMemo(
        () =>
            new Map(
                (active && kind === "expense" ? entries : [])
                    .filter((e) => e.kind === "project")
                    .map((e) => [e.id, e.name]),
            ),
        [active, kind, entries],
    );
    const reset = React.useCallback(() => set(journalDefaults(kind)), [kind]);
    const change = React.useMemo(() => {
        function field(key: "activity" | "group" | "stage" | "project" | "sort") {
            return (v: string | null) => set((old) => ({ ...old, [key]: v ?? "", page: 1 }));
        }
        return {
            group: field("group"),
            activity: field("activity"),
            search: (event: React.ChangeEvent<HTMLInputElement>) => {
                const search = event.currentTarget.value;
                set((old) => ({ ...old, search, page: 1 }));
            },
            stage: field("stage"),
            project: field("project"),
            sort: field("sort"),
            flip: () => set((old) => ({ ...old, desc: !old.desc, page: 1 })),
            resize: (size: number) => set((old) => ({ ...old, page: 1, size })),
            page: (page: number) => set((old) => ({ ...old, page })),
        };
    }, []);
    const group = listing ? t("Group", "Группа", "Група") : t("Store", "Магазин", "Магазин");
    const stage = t("Status", "Статус", "Статус");
    const project = t("Project", "Проект", "Проєкт");
    const positions = t("Items", "Позиции", "Позиції");
    const activity = t("Activity", "Активность", "Активність");
    const activities = React.useMemo(
        () => [
            { value: "active", label: t("Active", "Активные", "Активні") },
            { value: "inactive", label: t("Inactive", "Неактивные", "Неактивні") },
        ],
        [t],
    );
    const sorts = React.useMemo(
        () =>
            Object.entries({
                ...(purchase
                    ? {
                          id: t("Order ID", "Номер закупки", "Номер закупівлі"),
                          number: t("Order number", "Номер заказа", "Номер замовлення"),
                          group,
                          status: stage,
                      }
                    : listing
                      ? { name: t("Name", "Название", "Назва"), group, status: stage, activity }
                      : { project, notes: t("Notes", "Заметки", "Нотатки") }),
                date: t("Date", "Дата", "Дата"),
                positions,
            }).map(([value, label]) => ({ value, label })),
        [purchase, listing, t, group, stage, project, positions, activity],
    );
    const stages = React.useMemo(
        () =>
            active && (purchase || listing)
                ? unique([
                      ...(listing ? statusOptions(entries, "projects") : []),
                      ...rows.map((e) => e.status),
                  ]).map((value) => ({
                      value,
                      label: stageName(entries, purchase ? "purchases" : "projects", value, t),
                  }))
                : [],
        [active, purchase, listing, entries, rows, t],
    );
    const groups = React.useMemo(() => {
        if (!active || category) return [];
        const used = unique(rows.map((e) => e.group));
        return listing
            ? Array.from(new Set([...reference(entries, "groups"), ...used].filter(Boolean)))
            : used;
    }, [active, category, listing, entries, rows]);
    const projectOptions = React.useMemo(() => {
        const options = Array.from(projects, ([id, label]) => ({ value: String(id), label }));
        options.sort((a, b) => a.label.localeCompare(b.label));
        return options;
    }, [projects]);
    if (!active || !rows.length) {
        return { visible: rows, controls: null, pager: null };
    }
    const result = journalRows(rows, projects, q);

    const controls = (
        <Stack>
            {(listing || category) && (
                <Group grow>
                    <TextInput
                        label={
                            category
                                ? t("Search categories", "Поиск категорий", "Пошук категорій")
                                : t("Search projects", "Поиск проектов", "Пошук проєктів")
                        }
                        placeholder={
                            category
                                ? t("Name", "Название", "Назва")
                                : t("Name or notes", "Название или заметки", "Назва або нотатки")
                        }
                        value={q.search}
                        onChange={change.search}
                    />
                    <Select
                        label={activity}
                        placeholder={t("All", "Все", "Усі")}
                        clearable
                        data={activities}
                        value={q.activity || null}
                        onChange={change.activity}
                    />
                </Group>
            )}
            {!category && (
                <Group grow>
                    {purchase || listing ? (
                        <>
                            <Select
                                searchable
                                clearable
                                label={group}
                                data={groups}
                                value={q.group || null}
                                onChange={change.group}
                            />
                            <Select
                                searchable
                                clearable
                                label={stage}
                                data={stages}
                                value={q.stage || null}
                                onChange={change.stage}
                            />
                        </>
                    ) : (
                        <Select
                            searchable
                            clearable
                            label={project}
                            data={projectOptions}
                            value={q.project || null}
                            onChange={change.project}
                        />
                    )}
                    <Group wrap="nowrap" align="end">
                        <Select
                            flex={1}
                            label={t("Sort by", "Сортировать по", "Сортувати за")}
                            allowDeselect={false}
                            data={sorts}
                            value={q.sort}
                            onChange={change.sort}
                        />
                        <Tool
                            icon={q.desc ? ArrowDown : ArrowUp}
                            label={t("Reverse order", "Обратный порядок", "Зворотний порядок")}
                            click={change.flip}
                        />
                    </Group>
                </Group>
            )}
            <Group justify="space-between">
                <b>
                    {category
                        ? t("Categories", "Категории", "Категорії")
                        : purchase
                          ? t("Orders", "Заказы", "Замовлення")
                          : listing
                            ? t("Projects", "Проекты", "Проєкти")
                            : t("Expenses", "Расходы", "Витрати")}{" "}
                    · {result.total} / {rows.length}{" "}
                    {!category && (
                        <>
                            · {positions} · {result.positions}
                        </>
                    )}
                </b>
                <Button variant="default" onClick={reset}>
                    {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
                </Button>
            </Group>
            {(purchase || listing) && result.counts.size > 0 && (
                <Group>
                    {Array.from(result.counts, ([key, count]) => (
                        <small key={key}>
                            <Stage
                                entries={entries}
                                kind={purchase ? "purchases" : "projects"}
                                value={key}
                                t={t}
                            />{" "}
                            · {count}
                        </small>
                    ))}
                </Group>
            )}
            {!result.total && <p>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</p>}
        </Stack>
    );
    return {
        filtered: Boolean(q.search.trim() || q.activity),
        controls,
        visible: result.visible,
        pager: (
            <Pager
                page={result.page}
                count={result.total}
                size={q.size}
                go={change.page}
                resize={change.resize}
                t={t}
            />
        ),
    };
}
