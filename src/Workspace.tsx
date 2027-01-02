import { Button, Group, ScrollArea, SegmentedControl, Stack } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { Plus } from "lucide-react";
import * as React from "react";

import { NoMatches } from "./Browse";
import { categories, type Part, partIndex } from "./catalog";
import { useCategoryTree } from "./CategoryTree";
import { Dashboard } from "./Dashboard";
import { EmptyPage } from "./EmptyPage";
import { EntryForm } from "./EntryForm";
import { useJournal } from "./Journal";
import { JournalBrowser } from "./JournalBrowser";
import { JournalPreview } from "./JournalPreview";
import { JournalTable } from "./JournalTable";
import {
    type CategoryMove,
    emptyEntry,
    emptyLine,
    type Entry,
    inventory,
    overview,
    preferred,
    projectSnapshot,
    projectStock,
    sections,
    treePage,
} from "./ledger";
import { LibraryIdentity, libraryKey } from "./libraryIdentity";
import { Notes } from "./Notes";
import { PurchaseItems } from "./PurchaseItems";
import type { Rates } from "./rates";
import { type AskRemoval } from "./RemovalDialog";
import { desktop, type Preferences } from "./storage";
import { type Translate, translate } from "./ui";
import { ViewMode } from "./ViewMode";
const addIcon = <Plus size={16} />;
export type WorkspaceProps = {
    uuid: string;
    openCsv: () => void;
    focusPart: (id: number) => void;
    paths: Map<string, Entry[]>;
    prefs: Preferences;
    pref: (patch: Partial<Preferences>) => void;
    moveCategory: (move: CategoryMove) => void;
    saveNotes: (notes: Entry[]) => Promise<boolean>;
    reorderNotes: (notes: Entry[]) => void;
    askRemoval: AskRemoval;
    demoMode: boolean;
    t: Translate;
    parts: Part[];
    entries: Entry[];
    page: number;
    labels: string[];
    save: (e: Entry) => Promise<Entry | false>;
    navigate: (i: number) => void;
    editing: (value: boolean) => void;
};
export function Workspace({
    paths,
    focusPart,
    moveCategory,
    prefs,
    pref,
    saveNotes,
    reorderNotes,
    uuid,
    openCsv,
    askRemoval,
    demoMode,
    t,
    parts,
    entries,
    page,
    labels,
    save,
    navigate,
    editing,
}: WorkspaceProps) {
    const [draft, setDraft] = React.useState<Entry | null>(null);
    const kind = sections[page];
    const [quote, setQuote] = React.useState<Rates | null>(null);
    const [offline, markOffline] = React.useState(false);
    const needRates = kind === "purchase" || draft?.kind === "purchase";
    React.useEffect(() => {
        let live = true;
        if (desktop && needRates) {
            void invoke<Rates>("rates")
                .then((data) => {
                    if (live) {
                        markOffline(false);
                        setQuote(data);
                    }
                    return data;
                })
                .catch(() => {
                    if (live) {
                        setQuote(null);
                        markOffline(true);
                    }
                });
        }
        return () => {
            live = false;
        };
    }, [needRates]);
    const rates = React.useMemo(() => {
        if (!quote && !prefs.usd && !prefs.eur) {
            return null;
        }
        const values = { ...quote?.values };
        if (prefs.usd) {
            values.USD = prefs.usd;
        }
        if (prefs.eur) {
            values.EUR = prefs.eur;
        }
        return { date: quote?.date ?? "", cached: quote?.cached, values };
    }, [quote, prefs.usd, prefs.eur]);

    const [mode, setMode] = React.useState("list");
    const [journalMode, setJournalMode] = React.useState("list");
    const [view, setView] = React.useState("orders");
    const items = kind === "purchase" && view === "items";

    const begin = React.useCallback(
        (entry: Entry) => {
            setDraft(entry);
            editing(true);
        },
        [editing],
    );
    const done = React.useCallback(() => {
        setDraft(null);
        editing(false);
    }, [editing]);
    const create = React.useCallback(() => {
        const entry = emptyEntry(kind);
        if (kind === "project") {
            entry.status = preferred(entries, "projects");
        }
        if (kind === "purchase") {
            entry.status = preferred(entries, "purchases");
        }
        begin(entry);
    }, [begin, kind, entries]);
    const open = React.useCallback(
        (event: React.SyntheticEvent<HTMLButtonElement>) => {
            const found = entries.find((e) => e.id === Number(event.currentTarget.value));
            if (found) {
                begin(found);
            }
        },
        [entries, begin],
    );
    const go = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => navigate(Number(event.currentTarget.value)),
        [navigate],
    );
    const rows = React.useMemo(() => {
        const selected =
            kind === "category"
                ? Array.from(paths.values(), (path) => path[path.length - 1])
                : entries.filter((e) => e.kind === kind);
        if (demoMode && kind === "category") {
            const samples = categories.map((c, i) =>
                Object.assign(emptyEntry("category"), {
                    id: -i - 1,
                    name: translate(t, c),
                }),
            );
            return [...samples, ...selected];
        }
        return selected;
    }, [entries, kind, paths, demoMode, t]);
    const purchaseTabs = React.useMemo(
        () =>
            kind !== "purchase"
                ? []
                : [
                      {
                          value: "orders",
                          label: t("Orders", "Заказы", "Замовлення") + "  " + rows.length,
                      },
                      {
                          value: "items",
                          label:
                              t("Items", "Позиции", "Позиції") +
                              "  " +
                              rows.reduce((n, row) => n + row.lines.length, 0),
                      },
                  ],
        [t, rows, kind],
    );
    const dashboard = React.useMemo(
        () => (page === 0 ? { ...overview(entries), ...inventory(parts) } : null),
        [entries, page, parts],
    );
    const addChild = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => {
            begin({ ...emptyEntry("category"), parent: Number(event.currentTarget.value) });
        },
        [begin],
    );
    const scope = libraryKey(React.useContext(LibraryIdentity));
    const { hidden, renderCategory, branchActions } = useCategoryTree({
        scope,
        prefs,
        pref,
        kind,
        rows,
        paths,
        entries,
        parts,
        t,
        open,
        moveCategory,
        addChild,
        askRemoval,
    });
    const journal = useJournal(
        entries,
        rows,
        kind,
        t,
        !items &&
            !draft &&
            (kind === "purchase" ||
                kind === "expense" ||
                kind === "project" ||
                kind === "category"),
        hidden,
        parts,
    );
    const renderComposition = React.useCallback(
        (project: Entry, finish: () => void) => (
            <EntryForm
                paths={paths}
                composition
                initial={project}
                done={finish}
                t={t}
                entries={entries}
                parts={parts}
                prefs={prefs}
                rates={null}
                offline={false}
                save={save}
            />
        ),
        [entries, parts, prefs, save, t, paths],
    );

    const prepare = React.useCallback(
        (entry: Entry, target: "purchase" | "expense") => {
            const next = emptyEntry(target);
            next.name = entry.name;
            if (target === "expense") {
                next.project = entry.id;
                next.lines = projectSnapshot(entry);
            } else {
                next.status = preferred(entries, "purchases");
                next.lines = projectStock(entry, partIndex(parts)).missing.map((line) =>
                    Object.assign({}, emptyLine, line),
                );
            }
            begin(next);
        },
        [begin, entries, parts],
    );
    const [selected, setSelected] = React.useState(0);
    const choose = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) =>
            setSelected(Number(event.currentTarget.value)),
        [],
    );
    const visible = renderCategory ? treePage(journal.visible, paths) : journal.visible;
    const goToProjects = React.useCallback(() => navigate(3), [navigate]);
    const goToCategories = React.useCallback(() => navigate(2), [navigate]);
    if (dashboard && !parts.length && !entries.length && !draft) {
        return <EmptyPage title={labels[page]} t={t} page={page} action={goToCategories} />;
    }
    if (kind === "note") {
        return (
            <Notes
                entries={entries}
                scope={scope}
                prefs={prefs}
                pref={pref}
                rows={rows}
                t={t}
                editing={editing}
                saveNotes={saveNotes}
                reorderNotes={reorderNotes}
                askRemoval={askRemoval}
            />
        );
    }
    if (kind && !rows.length && !draft) {
        const needsProject = kind === "expense" && !entries.some((e) => e.kind === "project");
        return (
            <EmptyPage
                title={labels[page]}
                t={t}
                page={page}
                needsProject={needsProject}
                action={needsProject ? goToProjects : create}
                openCsv={kind === "category" && uuid ? openCsv : undefined}
            />
        );
    }
    if ((kind === "project" || kind === "purchase") && journal.browser) {
        return (
            <JournalBrowser
                journal={journal}
                browser={journal.browser}
                mode={journalMode}
                setMode={setJournalMode}
                selected={selected}
                choose={choose}
                open={open}
                create={create}
                title={labels[page]}
                purchase={kind === "purchase"}
                t={t}
                parts={parts}
                entries={entries}
                prefs={prefs}
                pref={pref}
                rates={rates}
                askRemoval={askRemoval}
                editing={editing}
                renderComposition={renderComposition}
                prepare={prepare}
                save={save}
            >
                {kind === "purchase" && (
                    <SegmentedControl data={purchaseTabs} value={view} onChange={setView} />
                )}
            </JournalBrowser>
        );
    }
    return (
        <ScrollArea className="catalogScroll">
            <main className="workspace" data-page={page}>
                {draft ? (
                    <EntryForm
                        paths={paths}
                        prefs={prefs}
                        rates={rates}
                        offline={offline}
                        key={draft.id}
                        created={setDraft}
                        initial={draft}
                        askRemoval={askRemoval}
                        done={done}
                        t={t}
                        entries={entries}
                        parts={parts}
                        save={save}
                    />
                ) : (
                    <Stack gap="lg" className="workspaceList">
                        {!dashboard && (
                            <Group justify="space-between">
                                <h1 className="spacer">{labels[page]}</h1>
                                {renderCategory && uuid && (
                                    <Button variant="default" onClick={openCsv}>
                                        CSV
                                    </Button>
                                )}
                                {items && (
                                    <SegmentedControl
                                        data={purchaseTabs}
                                        value={view}
                                        onChange={setView}
                                    />
                                )}
                                {(items || kind === "expense") && (
                                    <ViewMode mode={mode} change={setMode} compare={items} t={t} />
                                )}
                                {kind && (
                                    <Button leftSection={addIcon} onClick={create}>
                                        {items
                                            ? t("Add order", "Добавить заказ", "Додати замовлення")
                                            : kind === "expense"
                                              ? t(
                                                    "Write off parts",
                                                    "Списать детали",
                                                    "Списати деталі",
                                                )
                                              : t(
                                                    "Create category",
                                                    "Категория",
                                                    "Створити категорію",
                                                )}
                                    </Button>
                                )}
                            </Group>
                        )}
                        {dashboard && (
                            <Dashboard
                                open={open}
                                dashboard={dashboard}
                                go={go}
                                parts={parts}
                                labels={labels}
                                entries={entries}
                                focusPart={focusPart}
                                t={t}
                            />
                        )}
                        {renderCategory ? (
                            <Group className="categoryFilters">
                                {journal.controls}
                                <span className="spacer" />
                                {!journal.filtered && branchActions}
                            </Group>
                        ) : (
                            journal.controls
                        )}
                        {!renderCategory && journal.browser?.total === 0 && (
                            <NoMatches reset={journal.browser.reset} t={t} />
                        )}
                        {!items && (
                            <Stack
                                className={renderCategory ? "categoryRows" : undefined}
                                gap={renderCategory ? 0 : "md"}
                            >
                                {renderCategory && (
                                    <div className="treeHeader">
                                        <b>{t("Category", "Категория", "Категорія")}</b>
                                        <small className="treeTotals">
                                            <span>{t("Activity", "Активность", "Активність")}</span>
                                            <span>{t("Direct", "В категории", "У категорії")}</span>
                                            <span>
                                                {t("Subtree", "С вложенными", "З вкладеними")}
                                            </span>
                                        </small>
                                        <small>{t("Actions", "Действия", "Дії")}</small>
                                    </div>
                                )}
                                {renderCategory && journal.browser?.total === 0 && (
                                    <NoMatches reset={journal.browser.reset} t={t} />
                                )}
                                {renderCategory &&
                                    visible.map((e) => renderCategory(e, journal.filtered))}
                                {kind === "expense" &&
                                    (mode === "split" && visible.length > 0 ? (
                                        <JournalPreview
                                            item={
                                                visible.find((row) => row.id === selected) ??
                                                visible[0]
                                            }
                                            rows={visible}
                                            choose={choose}
                                            open={open}
                                            entries={entries}
                                            parts={parts}
                                            t={t}
                                            askRemoval={askRemoval}
                                            prefs={prefs}
                                            rates={rates}
                                        />
                                    ) : (
                                        <JournalTable
                                            rows={visible}
                                            t={t}
                                            entries={entries}
                                            parts={parts}
                                            open={open}
                                            askRemoval={askRemoval}
                                        />
                                    ))}
                            </Stack>
                        )}
                        {journal.pager}
                    </Stack>
                )}
                {kind === "purchase" && rows.length > 0 && (
                    <div hidden={!items || !!draft} className="itemList">
                        <PurchaseItems
                            mode={mode}
                            entries={entries}
                            parts={parts}
                            t={t}
                            open={open}
                        />
                    </div>
                )}
            </main>
        </ScrollArea>
    );
}
