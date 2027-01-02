import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import { demoEntry } from "../demoEntry";
import {
    applyMovement,
    categoryKey,
    type CategoryMove,
    type Entry,
    siblingConflict,
} from "../ledger";
import { reverseMove, savedNotice } from "../notices";
import { type Library, writeEntry } from "../storage";
import type { Translate } from "../ui";
import type { LibrarySession } from "./useLibrarySession";
import type { CatalogState } from "./useWindowCatalog";

export function useJournalWrites(
    session: LibrarySession,
    { paths, names, browse }: CatalogState,
    t: Translate,
    blocked: boolean,
) {
    const { filter } = browse;
    const {
        fail,
        busy,
        write,
        connected,
        path,
        refreshCatalog,
        entries,
        setEntries,
        notice,
        notify,
        dismiss,
        revisionRef,
        parts,
        setParts,
    } = session;
    const moveCategory = React.useCallback(
        async (move: CategoryMove, undoing = false) => {
            if (busy) {
                return;
            }
            const moving = entries.find((row) => row.id === move.source);
            if (moving && siblingConflict(entries, { ...moving, parent: move.parent })) {
                fail("categoryName");
                return;
            }
            if (!connected) {
                const ranks = new Map(move.siblings.map((id, i) => [id, i]));
                setEntries((old) =>
                    old.map((row) => {
                        const rank = ranks.get(row.id);
                        return rank === undefined
                            ? row
                            : { ...row, parent: move.parent, categoryOrder: rank + 1 };
                    }),
                );
                return;
            }
            await write(async () => {
                const updated = await invoke<Library>("move_category", {
                    uuid: connected,
                    path,
                    ...move,
                });
                refreshCatalog(updated);
                if (moving) {
                    const name = moving.name;
                    notify({
                        message: undoing
                            ? t("Move undone", "Перемещение отменено", "Переміщення скасовано")
                            : t(`“${name}” moved`, `«${name}» перемещена`, `«${name}» переміщено`),
                        undo: undoing ? undefined : reverseMove(moving, entries, updated.entries),
                    });
                }
            }, "reload");
        },
        [notify, write, setEntries, fail, busy, connected, path, refreshCatalog, entries, t],
    );
    const undoMove = React.useCallback(() => {
        if (notice?.undo && !blocked) {
            const restore = notice.undo;
            dismiss();
            void moveCategory(restore, true);
        }
    }, [notice, blocked, dismiss, moveCategory]);
    const saveEntry = React.useCallback(
        async (entry: Entry): Promise<Entry | false> => {
            const prior = entries.find((e) => e.id === entry.id);
            if (entry.kind === "category" && siblingConflict(entries, entry)) {
                fail("categoryName");
                return false;
            }
            const adjusted = connected ? parts : applyMovement(parts, prior, entry, entries);
            if (adjusted !== parts && adjusted.some((p) => p.stock < 0)) {
                fail("stock");
                return false;
            }
            return write(async () => {
                let saved: Entry;
                if (connected) {
                    const result = await writeEntry(connected, path, revisionRef.current, entry);
                    refreshCatalog(result.library);
                    saved = result.saved;
                } else {
                    const result = demoEntry(entry, prior, entries, adjusted, names, paths);
                    saved = result.saved;
                    setParts(result.parts);
                    setEntries((old) =>
                        prior
                            ? old.map((row) => (row.id === saved.id ? saved : row))
                            : [saved, ...old],
                    );
                }
                if (prior?.kind === "category" && categoryKey(prior) !== categoryKey(saved)) {
                    filter((old) =>
                        old.map((value, i) =>
                            i === 0 && value === categoryKey(prior) ? categoryKey(saved) : value,
                        ),
                    );
                }
                notify({ message: savedNotice(entry, entries, t) });
                return saved;
            });
        },
        [
            write,
            setEntries,
            setParts,
            revisionRef,
            fail,
            connected,
            path,
            entries,
            parts,
            names,
            refreshCatalog,
            paths,
            filter,
            notify,
            t,
        ],
    );
    const saveReference = React.useCallback(
        async (entry: Entry) => Boolean(await saveEntry(entry)),
        [saveEntry],
    );

    return { moveCategory, undoMove, saveEntry, saveReference };
}

export function useNoteWrites(session: LibrarySession, t: Translate) {
    const {
        busy,
        write,
        connected,
        path,
        refreshCatalog,
        entries,
        setEntries,
        notify,
        revisionRef,
    } = session;
    const saveNotes = React.useCallback(
        async (notes: Entry[]) => {
            if (busy) {
                return false;
            }
            return write(async () => {
                if (connected) {
                    refreshCatalog(
                        await invoke<Library>("save_notes", {
                            uuid: connected,
                            path,
                            revision: revisionRef.current,
                            notes,
                        }),
                    );
                    notify({ message: t("Note saved", "Заметка сохранена", "Нотатку збережено") });
                    return true;
                }
                let next = entries.reduce((n, e) => Math.max(n, e.id + 1), 1);
                const saved = notes.map((e) => ({
                    ...e,
                    name: e.name.trim(),
                    id: e.id === -1 ? next++ : e.id,
                    revision: e.revision + 1,
                }));
                const byId = new Map(saved.map((e) => [e.id, e]));
                const added = saved.filter((_, i) => notes[i].id === -1);
                added.sort((a, b) => b.id - a.id);
                setEntries((old) => [...added, ...old.map((e) => byId.get(e.id) ?? e)]);
                return true;
            });
        },
        [notify, write, setEntries, revisionRef, busy, connected, entries, path, refreshCatalog, t],
    );
    const reorderNotes = React.useCallback(
        async (notes: Entry[]) => {
            if (busy) {
                return;
            }
            if (!connected) {
                setEntries((old) => [...notes, ...old.filter((row) => row.kind !== "note")]);
                return;
            }
            await write(async () => {
                refreshCatalog(
                    await invoke<Library>("reorder_notes", {
                        uuid: connected,
                        path,
                        notes: notes.map((row) => [row.id, row.revision]),
                    }),
                );
            }, "reload");
        },
        [write, setEntries, busy, connected, path, refreshCatalog],
    );

    return { saveNotes, reorderNotes };
}
