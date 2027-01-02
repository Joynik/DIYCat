import { Button, Group, Select, TextInput } from "@mantine/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import * as React from "react";

import { type Part, partIndex } from "./catalog";
import {
    type Entry,
    filterChoices,
    journalDefaults,
    journalRows,
    type Kind,
    projectStock,
    purchaseStatuses,
    reference,
    statusOptions,
} from "./ledger";
import { Pager } from "./Pager";
import { stageColor, stageName } from "./Stage";
import { Tool, type Translate } from "./ui";

export function useJournal(
    entries: Entry[],
    rows: Entry[],
    kind: Kind,
    t: Translate,
    active: boolean,
    hidden: Set<number> | undefined,
    parts: Part[],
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
    const [availability, chooseAvailability] = React.useState<string | null>(null);
    const availabilityOptions = React.useMemo(
        () => [
            { value: "ready", label: t("Complete", "Всё в наличии", "Усе в наявності") },
            { value: "short", label: t("Missing parts", "Есть дефицит", "Є дефіцит") },
            { value: "empty", label: t("No components", "Без компонентов", "Без компонентів") },
        ],
        [t],
    );
    const matches = React.useMemo(() => {
        if (!active || !listing || !availability) {
            return rows;
        }
        const index = partIndex(parts);
        return rows.filter(
            (row) =>
                (row.lines.length === 0
                    ? "empty"
                    : projectStock(row, index).missing.length
                      ? "short"
                      : "ready") === availability,
        );
    }, [active, listing, availability, parts, rows]);
    const setAvailability = React.useCallback((v: string | null) => {
        chooseAvailability(v);
        set((old) => ({ ...old, page: 1 }));
    }, []);
    const reset = React.useCallback(() => {
        chooseAvailability(null);
        set(journalDefaults(kind));
    }, [kind]);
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
                ? filterChoices(
                      listing ? statusOptions(entries, "projects") : purchaseStatuses(entries),
                      rows.map((e) => e.status),
                  ).map((value) => ({
                      value,
                      label: stageName(entries, purchase ? "purchases" : "projects", value, t),
                  }))
                : [],
        [active, purchase, listing, entries, rows, t],
    );
    const groups = React.useMemo(() => {
        if (!active || category) {
            return [];
        }
        return filterChoices(
            reference(entries, listing ? "groups" : "stores"),
            rows.map((e) => e.group),
        );
    }, [active, category, listing, entries, rows]);
    const projectOptions = React.useMemo(() => {
        const options = Array.from(projects, ([id, label]) => ({ value: String(id), label }));
        options.sort((a, b) => a.label.localeCompare(b.label));
        return options;
    }, [projects]);
    if (!active || !rows.length) {
        return { visible: rows, controls: null, pager: null };
    }
    const result = journalRows(matches, projects, q, hidden, "catalog");

    const pool = q.stage
        ? journalRows(matches, projects, { ...q, stage: "" }, hidden, "catalog")
        : result;
    const scopes = [
        { key: "", label: t("All", "Все", "Усі"), count: pool.total },
        ...stages.map(({ label, value }) => ({
            key: value,
            label,
            count: pool.counts.get(value) ?? 0,
            tone: value,
            color: stageColor(entries, purchase ? "purchases" : "projects", value),
        })),
    ];
    const sortControl = (
        <Group gap="xs" wrap="nowrap">
            <Select
                aria-label={t("Sort by", "Сортировать по", "Сортувати за")}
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
    );
    const activityControl = (
        <Select
            aria-label={activity}
            placeholder={t("All categories", "Все категории", "Усі категорії")}
            clearable
            data={activities}
            value={q.activity || null}
            onChange={change.activity}
        />
    );
    const controls = category ? (
        <>
            <TextInput
                aria-label={t("Search categories", "Поиск категорий", "Пошук категорій")}
                placeholder={t("Search categories", "Поиск категорий", "Пошук категорій")}
                value={q.search}
                onChange={change.search}
            />
            {activityControl}
        </>
    ) : kind === "expense" ? (
        <Group className="expenseFilters" gap="xs">
            <Select
                searchable
                clearable
                aria-label={project}
                placeholder={t("All projects", "Все проекты", "Усі проєкти")}
                data={projectOptions}
                value={q.project || null}
                onChange={change.project}
            />
            {sortControl}
            <TextInput
                aria-label={t("Search expenses", "Поиск расходов", "Пошук витрат")}
                placeholder={t("Search", "Поиск", "Пошук")}
                value={q.search}
                onChange={change.search}
            />
            <Button variant="subtle" color="gray" onClick={reset}>
                {t("Reset", "Сбросить", "Скинути")}
            </Button>
            <span className="spacer" />
            <b>
                {t("Expenses", "Списания", "Списання")} · {result.total}　{positions} ·{" "}
                {result.positions}
            </b>
        </Group>
    ) : (
        <Group>
            {listing && (
                <Select
                    aria-label={activity}
                    placeholder={activity}
                    clearable
                    data={activities}
                    value={q.activity || null}
                    onChange={change.activity}
                />
            )}
            <Button variant="default" onClick={reset}>
                {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
            </Button>
        </Group>
    );
    const quickFilters = (purchase || listing) && (
        <>
            <Select
                searchable
                clearable
                aria-label={group}
                placeholder={
                    purchase
                        ? t("All stores", "Все магазины", "Усі магазини")
                        : t("All groups", "Все группы", "Усі групи")
                }
                data={groups}
                value={q.group || null}
                onChange={change.group}
            />
            {purchase && (
                <Select
                    searchable
                    clearable
                    aria-label={stage}
                    placeholder={t("All statuses", "Все статусы", "Усі статуси")}
                    data={stages}
                    value={q.stage || null}
                    onChange={change.stage}
                />
            )}
            {sortControl}
            {listing && (
                <Select
                    clearable
                    data={availabilityOptions}
                    value={availability}
                    onChange={setAvailability}
                    placeholder={t("Availability", "Комплектность", "Комплектність")}
                    aria-label={t("Availability", "Комплектность", "Комплектність")}
                />
            )}
        </>
    );
    return {
        browser: {
            scopes,
            quickFilters,
            q,
            reset,
            change,
            total: result.total,
            active: result.active,
            positions: result.positions,
        },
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
