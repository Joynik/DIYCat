import { Button, Group, Pagination, Select, Stack } from "@mantine/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import * as React from "react";

import { type Entry, journalDefaults, journalRows } from "./ledger";
import { status, Tool, type Translate } from "./ui";

const unique = (values: string[]) => {
    const result = Array.from(new Set(values.filter(Boolean)));
    result.sort();
    return result;
};
export function useJournal(
    entries: Entry[],
    rows: Entry[],
    purchase: boolean,
    t: Translate,
    active: boolean,
) {
    const [q, set] = React.useState(() => journalDefaults(purchase));
    const projects = React.useMemo(
        () => new Map(entries.filter((e) => e.kind === "project").map((e) => [e.id, e.name])),
        [entries],
    );
    const reset = React.useCallback(() => set(journalDefaults(purchase)), [purchase]);
    const change = React.useMemo(() => {
        function field(key: "store" | "stage" | "project" | "sort") {
            return (v: string | null) => set((old) => ({ ...old, [key]: v ?? "", page: 1 }));
        }
        return {
            store: field("store"),
            stage: field("stage"),
            project: field("project"),
            sort: field("sort"),
            flip: () => set((old) => ({ ...old, desc: !old.desc, page: 1 })),
            page: (page: number) => set((old) => ({ ...old, page })),
        };
    }, []);
    const store = t("Store", "Магазин", "Магазин");
    const stage = t("Status", "Статус", "Статус");
    const project = t("Project", "Проект", "Проєкт");
    const positions = t("Items", "Позиции", "Позиції");
    const sorts = React.useMemo(
        () =>
            Object.entries({
                ...(purchase
                    ? {
                          id: t("Order ID", "Номер закупки", "Номер закупівлі"),
                          number: t("Order number", "Номер заказа", "Номер замовлення"),
                          store,
                          status: stage,
                      }
                    : { project, notes: t("Notes", "Заметки", "Нотатки") }),
                date: t("Date", "Дата", "Дата"),
                positions,
            }).map(([value, label]) => ({ value, label })),
        [purchase, t, store, stage, project, positions],
    );
    const stages = React.useMemo(
        () =>
            active && purchase
                ? unique(rows.map((e) => e.status)).map((value) => ({
                      value,
                      label: status(value, t),
                  }))
                : [],
        [active, purchase, rows, t],
    );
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
            <Group grow>
                {purchase ? (
                    <>
                        <Select
                            searchable
                            clearable
                            label={store}
                            data={unique(rows.map((e) => e.group))}
                            value={q.store || null}
                            onChange={change.store}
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
            <Group justify="space-between">
                <b>
                    {purchase
                        ? t("Orders", "Заказы", "Замовлення")
                        : t("Expenses", "Расходы", "Витрати")}{" "}
                    · {result.total} / {rows.length} · {positions} · {result.positions}
                </b>
                <Button variant="default" onClick={reset}>
                    {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
                </Button>
            </Group>
            {purchase && result.counts.size > 0 && (
                <Group>
                    {Array.from(result.counts, ([key, count]) => (
                        <small key={key}>
                            {status(key, t)} · {count}
                        </small>
                    ))}
                </Group>
            )}
            {!result.total && <p>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</p>}
        </Stack>
    );
    return {
        controls,
        visible: result.visible,
        pager:
            result.pages > 1 ? (
                <Pagination total={result.pages} value={result.page} onChange={change.page} />
            ) : null,
    };
}
