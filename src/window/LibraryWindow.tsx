import { Modal, ScrollArea } from "@mantine/core";
import * as React from "react";
import { useEffect } from "react";

import { Catalog } from "../ComponentBrowser";
import { LinkedPartEditor } from "../Details";
import { Editor } from "../Editor";
import { Exchange } from "../Exchange";
import { LibraryIdentity } from "../libraryIdentity";
import { folderName } from "../libraryNames";
import type { pageIcons } from "../navigation";
import { RemovalDialog } from "../RemovalDialog";
import { type Library, type Preferences, writePreferences } from "../storage";
import type { Translate } from "../ui";
import { Workspace } from "../Workspace";
import { useComponentEditor } from "./useComponentEditor";
import { useJournalWrites, useNoteWrites } from "./useJournalWrites";
import { useLibraryAccess, useLibrarySession } from "./useLibrarySession";
import { useRemoval } from "./useRemoval";
import { useWindowCatalog } from "./useWindowCatalog";
import { useWindowNavigation } from "./useWindowNavigation";
import { WindowFeedback } from "./WindowFeedback";
import { Sidebar } from "./WindowNavigation";
import { WindowSettings } from "./WindowSettings";
const StableCatalog = React.memo(Catalog);
const StableWorkspace = React.memo(Workspace);
// Navigation must not recreate the theme context and invalidate every mounted control.
export function LibraryWindow({
    prefs,
    setPrefs,
    library,
    problem,
}: {
    prefs: Preferences;
    setPrefs: React.Dispatch<React.SetStateAction<Preferences>>;
    library: Library | null;
    problem: string;
}) {
    const session = useLibrarySession(library, problem);
    const {
        identity,
        fail,
        connected,
        path,
        alias,
        parts,
        entries,
        welcome,
        busy,
        csvBusy,
        busyCsv,
    } = session;
    const { lang, compact } = prefs;
    const pref = React.useCallback(
        (changes: Partial<Preferences>) => {
            setPrefs((old) => ({ ...old, ...changes }));
            void writePreferences(changes).catch((e: unknown) => fail(String(e)));
        },
        [fail, setPrefs],
    );
    useEffect(() => {
        document.documentElement.lang = lang;
    }, [lang]);
    const t = React.useCallback<Translate>(
        (en, ru, uk) => (lang === "ru" ? ru : lang === "uk" ? uk : en),
        [lang],
    );
    const libraryName = connected ? alias || folderName(path) : t("Demo", "Демо", "Демо");

    const catalog = useWindowCatalog(session, t);
    const { browse, paths, choices, definitions, rules } = catalog;
    const nav = useWindowNavigation(session, catalog);
    const { page, workspacePage, editing, draft } = nav;
    const { review, askRemoval, cancelRemoval, confirmRemoval } = useRemoval(
        session,
        browse.select,
        t,
    );
    const blocked = busy || !!draft || editing || !!review || csvBusy;

    const { reload, existingLibrary } = useLibraryAccess(session, nav.switchLibrary, blocked);
    const { persist, savePart, newPart, editorCsv, openEditorCsv, closeEditorCsv, refreshEditor } =
        useComponentEditor(session, nav, catalog, t);
    const { moveCategory, undoMove, saveEntry, saveReference } = useJournalWrites(
        session,
        catalog,
        t,
        blocked,
    );
    const { saveNotes, reorderNotes } = useNoteWrites(session, t);
    const title = t("Components", "Компоненты", "Компоненти");
    const settingsTitle = t("Settings", "Настройки", "Налаштування");
    const labels = React.useMemo<string[] & { length: typeof pageIcons.length }>(
        () => [
            t("Overview", "Обзор", "Огляд"),
            title,
            t("Categories", "Категории", "Категорії"),
            t("Projects", "Проекты", "Проєкти"),
            t("Purchases", "Закупки", "Закупівлі"),
            t("Expenses", "Расходы", "Витрати"),
            t("Notes", "Заметки", "Нотатки"),
        ],
        [t, title],
    );
    const toggleNav = React.useCallback(() => pref({ compact: !compact }), [compact, pref]);
    const panel = (welcome || nav.settings !== null) && (
        <WindowSettings
            session={session}
            nav={nav}
            catalog={catalog}
            existingLibrary={existingLibrary}
            prefs={prefs}
            pref={pref}
            libraryName={libraryName}
            title={settingsTitle}
            t={t}
            save={saveReference}
        />
    );
    return (
        <LibraryIdentity.Provider value={identity}>
            {welcome && panel}
            <WindowFeedback
                session={session}
                blocked={blocked}
                reload={reload}
                undoMove={undoMove}
                t={t}
            />
            {review && (
                <RemovalDialog
                    t={t}
                    review={review}
                    cancel={cancelRemoval}
                    confirm={confirmRemoval}
                    busy={busy}
                />
            )}
            {editorCsv && draft && (
                <Modal
                    opened
                    centered
                    size="xl"
                    title={"CSV · " + draft.name}
                    onClose={closeEditorCsv}
                    closeOnClickOutside={false}
                    closeOnEscape={!csvBusy}
                    withCloseButton={!csvBusy}
                >
                    <Exchange
                        fixed
                        selected={draft.id}
                        initialMode="card"
                        t={t}
                        uuid={connected}
                        path={path}
                        paths={paths}
                        parts={parts}
                        editing={busyCsv}
                        refresh={refreshEditor}
                    />
                </Modal>
            )}
            <div
                inert={busy || welcome}
                className={"shell" + (compact ? " compact" : "")}
                lang={lang}
                data-dense={prefs.dense}
            >
                <Sidebar
                    nav={nav}
                    compact={compact}
                    t={t}
                    toggleNav={toggleNav}
                    libraryName={libraryName}
                    labels={labels}
                    settingsTitle={settingsTitle}
                    csvBusy={csvBusy}
                />
                {!welcome && panel}
                {page !== 9 && workspacePage !== 1 && !draft && (
                    <div className="pageSlot" inert={page === 1}>
                        <LinkedPartEditor.Provider
                            value={editing || busy || draft ? null : nav.editLinked}
                        >
                            <StableWorkspace
                                uuid={connected}
                                openCsv={nav.openCategories}
                                pref={pref}
                                prefs={prefs}
                                focusPart={nav.focusPart}
                                paths={paths}
                                moveCategory={moveCategory}
                                saveNotes={saveNotes}
                                reorderNotes={reorderNotes}
                                askRemoval={askRemoval}
                                key={workspacePage + "-" + nav.generation}
                                demoMode={!connected}
                                t={t}
                                entries={entries}
                                parts={parts}
                                labels={labels}
                                page={workspacePage}
                                navigate={nav.navigate}
                                save={saveEntry}
                                editing={nav.markEditing}
                            />
                        </LinkedPartEditor.Provider>
                    </div>
                )}
                {draft ? (
                    <ScrollArea className="catalogScroll">
                        <Editor
                            paths={paths}
                            parts={parts}
                            entries={entries}
                            demoMode={!connected}
                            categories={choices[0]}
                            fields={definitions}
                            rules={rules}
                            t={t}
                            part={draft}
                            cancel={nav.cancelEdit}
                            save={savePart}
                            openCsv={openEditorCsv}
                        />
                    </ScrollArea>
                ) : (
                    (page === 1 || page === 9 || nav.journal !== null) &&
                    !editing && (
                        <div className="pageSlot" inert={page !== 1}>
                            <StableCatalog
                                browse={browse}
                                t={t}
                                title={title}
                                parts={parts}
                                entries={entries}
                                connected={connected}
                                paths={paths}
                                rules={rules}
                                choices={choices}
                                prefs={prefs}
                                pref={pref}
                                edit={nav.openEditor}
                                persist={persist}
                                askRemoval={askRemoval}
                                newPart={newPart}
                                openCardCsv={nav.openCardCsv}
                                openProducts={nav.openProducts}
                            />
                        </div>
                    )
                )}
            </div>
        </LibraryIdentity.Provider>
    );
}
