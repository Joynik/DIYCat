import * as React from "react";

import { BrowseHeader, BrowseTools, NoMatches, PageTitle, ScopeBar } from "./Browse";
import type { useJournal } from "./Journal";
import { JournalPreview } from "./JournalPreview";
import { JournalTable } from "./JournalTable";
import type { Entry } from "./ledger";
import type { Rates } from "./rates";
import { ViewMode } from "./ViewMode";
import type { WorkspaceProps } from "./Workspace";
type Journal = ReturnType<typeof useJournal>;
type Props = Pick<
    WorkspaceProps,
    "t" | "entries" | "parts" | "pref" | "prefs" | "askRemoval" | "editing" | "save"
> & {
    mode: string;
    setMode: (value: string) => void;
    journal: Journal;
    browser: NonNullable<Journal["browser"]>;
    selected: number;
    choose: React.MouseEventHandler<HTMLButtonElement>;
    open: React.ReactEventHandler<HTMLButtonElement>;
    create: () => void;
    title: string;
    purchase: boolean;
    rates: Rates | null;
    children?: React.ReactNode;
    prepare: (entry: Entry, kind: "expense" | "purchase") => void;
    renderComposition: (entry: Entry, finish: () => void) => React.ReactNode;
};

export function JournalBrowser({
    journal,
    mode,
    setMode,
    browser,
    selected,
    choose,
    open,
    create,
    title,
    purchase,
    rates,
    children,
    t,
    entries,
    parts,
    pref,
    prefs,
    askRemoval,
    editing,
    save,
    renderComposition,
    prepare,
}: Props) {
    const split = mode === "split";
    const { q, change, scopes, reset } = browser;
    const positions = t("Items", "Позиции", "Позиції");
    const item = journal.visible.find((row) => row.id === selected) ?? journal.visible[0];
    const modes = React.useMemo(
        () => <ViewMode mode={mode} change={setMode} t={t} project={!purchase} />,
        [mode, setMode, t, purchase],
    );
    return (
        <main className="browse journalBrowser">
            <BrowseHeader>
                <PageTitle
                    title={title}

                    create={create}
                    label={
                        purchase
                            ? t("Add order", "Добавить заказ", "Додати замовлення")
                            : t("Create project", "Создать проект", "Створити проєкт")
                    }
                >
                    {children}
                    {modes}
                </PageTitle>

                <BrowseTools
                    journal
                    quickFilters={browser.quickFilters}
                    t={t}
                    prefs={prefs}
                    pref={pref}
                    query={q.search}
                    change={change.search}
                    hint={
                        purchase
                            ? t("Number or store", "Номер или магазин", "Номер або магазин")
                            : t(
                                  "Name, group or notes",
                                  "Название, группа или заметки",
                                  "Назва, група або нотатки",
                              )
                    }
                    active={!!(q.activity || q.stage || q.group)}
                >
                    {journal.controls}
                </BrowseTools>
                {!purchase && <ScopeBar options={scopes} value={q.stage} change={change.stage} />}
            </BrowseHeader>
            <div className="splitPane">
                {item && !split ? (
                    <JournalTable
                        rows={journal.visible}
                        entries={entries}
                        parts={parts}
                        askRemoval={askRemoval}
                        t={t}
                        open={open}
                    />
                ) : item ? (
                    <JournalPreview
                        rows={journal.visible}
                        item={item}
                        choose={choose}
                        open={open}
                        entries={entries}
                        parts={parts}
                        t={t}
                        askRemoval={askRemoval}
                        prepare={prepare}
                        save={save}
                        renderComposition={renderComposition}
                        editing={editing}
                        prefs={prefs}
                        rates={rates}
                    />
                ) : (
                    <NoMatches reset={reset} t={t} />
                )}
            </div>
            <footer>
                <span>
                    {t("Shown", "Показано", "Показано")} {journal.visible.length} / {browser.total}
                    {!purchase &&
                        " · " + t("Active", "Активных", "Активних") + " " + browser.active}
                </span>
                {journal.pager}
                <span>
                    {positions} · {browser.positions}
                </span>
            </footer>
        </main>
    );
}
