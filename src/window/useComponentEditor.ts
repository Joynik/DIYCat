import * as React from "react";
import { useState } from "react";

import { blank, matches, type Part } from "../catalog";
import { preferred } from "../ledger";
import { type Library, writePart } from "../storage";
import type { Translate } from "../ui";
import type { LibrarySession } from "./useLibrarySession";
import type { CatalogState } from "./useWindowCatalog";
import type { WindowNavigation } from "./useWindowNavigation";

export function useComponentEditor(
    session: LibrarySession,
    nav: WindowNavigation,
    { browse, paths, names }: CatalogState,
    t: Translate,
) {
    const {
        write,
        connected,
        path,
        revisionRef,
        acceptRevision,
        parts,
        setParts,
        notify,
        refreshCatalog,
        entries,
    } = session;
    const { select, reset, q, filters, fav } = browse;
    const { draft, edit, navigate, openEditor } = nav;
    const persist = React.useCallback(
        async (p: Part, editor: boolean, stay = false) => {
            await write(async () => {
                const result = connected
                    ? await writePart(connected, path, revisionRef.current, p)
                    : null;
                if (result) {
                    acceptRevision(result.revision);
                }
                const saved = result
                    ? result.saved
                    : p.id < 0
                      ? { ...p, id: parts.reduce((n, row) => Math.max(n, row.id + 1), 9) }
                      : stay
                        ? { ...p, revision: p.revision + 1 }
                        : p;
                setParts((old) =>
                    p.id < 0
                        ? [saved, ...old]
                        : old.map((row) => (row.id === saved.id ? saved : row)),
                );
                if (editor) {
                    if (!matches(saved, q, filters, fav, paths.get(saved.category))) {
                        reset();
                    }
                    select(saved.id);
                    edit(stay ? saved : null);
                    notify({ message: t("Saved", "Сохранено", "Збережено") });
                }
            });
        },
        [
            edit,
            notify,
            write,
            acceptRevision,
            setParts,
            revisionRef,

            connected,
            path,
            parts,
            q,
            filters,
            fav,
            reset,
            paths,
            select,
            t,
        ],
    );
    const [editorCsv, showCsv] = useState(false);
    const openEditorCsv = React.useCallback(() => showCsv(true), []);
    const closeEditorCsv = React.useCallback(() => showCsv(false), []);
    const refreshEditor = React.useCallback(
        (data: Library) => {
            const row = data.parts.find((p) => p.id === draft?.id);
            refreshCatalog(data);
            if (row) {
                edit(row);
                select(row.id);
            }
        },
        [edit, draft?.id, refreshCatalog, select],
    );
    const savePart = React.useCallback(
        (p: Part, stay: boolean) => {
            void persist(p, true, stay);
        },
        [persist],
    );
    const newPart = React.useCallback(() => {
        if (!names.length) {
            navigate(2);
            return;
        }
        openEditor({ ...blank, status: preferred(entries, "components") });
    }, [navigate, names.length, entries, openEditor]);

    return { persist, savePart, newPart, editorCsv, openEditorCsv, closeEditorCsv, refreshEditor };
}
