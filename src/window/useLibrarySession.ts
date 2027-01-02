import { invoke } from "@tauri-apps/api/core";
import * as React from "react";
import { useEffect, useState } from "react";

import { useSchedule } from "../Backup";
import { demo } from "../catalog";
import { latestRead } from "../latestRead";
import type { CategoryMove, Entry } from "../ledger";
import { desktop, type Library, openLibrary } from "../storage";

export type LibrarySession = ReturnType<typeof useLibrarySession>;
export function useLibrarySession(library: Library | null, problem: string) {
    const [notice, notify] = useState<{ message: string; undo?: CategoryMove } | null>(null);
    const dismiss = React.useCallback(() => notify(null), []);
    useEffect(() => {
        if (!notice) {
            return undefined;
        }
        const handle = setTimeout(() => notify(null), 2200);
        return () => clearTimeout(handle);
    }, [notice]);
    const [error, setError] = useState(problem);
    const [connected, connect] = useState(library?.uuid ?? "");
    const [changed, setChanged] = useState(problem === "remoteChanged");
    const fail = React.useCallback((message: string) => {
        if (message === "remoteChanged" || message === "stale") {
            setChanged(true);
        }
        setError(message);
    }, []);
    const revisionRef = React.useRef(library?.revision ?? "");
    const [path, setPath] = useState(library?.path ?? "");
    const [welcome, ask] = useState(desktop && !library);
    const [busy, setBusy] = useState(false);
    const scheduledBackup = useSchedule(connected, path, fail, busy);
    const clearError = React.useCallback(() => fail(""), [fail]);
    const [alias, setAlias] = useState(library?.name);
    const [entries, setEntries] = useState<Entry[]>(library?.entries ?? []);
    const [parts, setParts] = useState(library?.parts ?? demo);
    const acceptRevision = React.useCallback((revision: string, warning?: string) => {
        revisionRef.current = revision;
        setChanged(warning === "remoteChanged");
    }, []);
    const refreshCatalog = React.useCallback(
        (data: Library) => {
            acceptRevision(data.revision, data.warning);
            setEntries(data.entries);
            setParts(data.parts);
        },
        [acceptRevision],
    );
    // A second click can arrive before React renders the busy state.
    const writing = React.useRef(false);
    const write = React.useCallback(
        async <T>(
            operation: () => Promise<T>,
            onError: "keepDraft" | "reload" = "keepDraft",
        ): Promise<T | false> => {
            if (busy || writing.current) {
                return false;
            }
            writing.current = true;
            setBusy(true);
            try {
                return await operation();
            } catch (reason) {
                fail(String(reason));
                if (connected && onError === "reload") {
                    const latest = await openLibrary().catch(() => null);
                    if (latest?.uuid === connected && latest.path === path) {
                        refreshCatalog(latest);
                    }
                }
                return false;
            } finally {
                writing.current = false;
                setBusy(false);
            }
        },
        [busy, fail, connected, path, refreshCatalog],
    );
    const [csvBusy, busyCsv] = useState(false);
    useEffect(() => {
        if (!desktop || !connected || busy || csvBusy || changed) {
            return undefined;
        }
        const reader = latestRead<boolean>(setChanged, (reason) => fail(String(reason)));
        let checking = false;
        const check = () => {
            if (document.hidden || checking) {
                return;
            }
            checking = true;
            void reader
                .run(() =>
                    invoke<boolean>("library_changed", {
                        viewed: { path, uuid: connected },
                        revision: revisionRef.current,
                    }),
                )
                .finally(() => {
                    checking = false;
                });
        };
        window.addEventListener("focus", check);
        const timer = window.setInterval(check, 10000);
        return () => {
            reader.cancel();
            window.clearInterval(timer);
            window.removeEventListener("focus", check);
        };
    }, [connected, path, busy, csvBusy, changed, fail]);
    const enterDemo = React.useCallback(() => ask(false), []);
    const identity = React.useMemo(
        () => (connected ? { uuid: connected, path } : null),
        [connected, path],
    );

    const activate = React.useCallback(
        (selected: Library) => {
            dismiss();
            setError(selected.warning ?? "");
            connect(selected.uuid);
            setPath(selected.path);
            setAlias(selected.name);
            refreshCatalog(selected);
            ask(false);
        },
        [dismiss, refreshCatalog],
    );
    return {
        identity,
        path,
        connected,
        alias,
        welcome,
        enterDemo,
        busy,
        setBusy,
        csvBusy,
        busyCsv,
        scheduledBackup,
        activate,
        error,
        clearError,
        changed,
        acceptRevision,
        fail,
        revisionRef,
        refreshCatalog,
        write,
        entries,
        setEntries,
        parts,
        setParts,
        notice,
        notify,
        dismiss,
    };
}

export function useLibraryAccess(
    session: LibrarySession,
    switchLibrary: (data: Library) => void,
    blocked: boolean,
) {
    const { connected, path, fail, write, refreshCatalog } = session;
    const reload = React.useCallback(async () => {
        if (blocked) {
            return;
        }
        await write(async () => {
            const data = await openLibrary();
            if (data?.warning) {
                fail(data.warning);
            }
            if (!data) {
                fail("libraryMissing");
            } else if (data.uuid === connected && data.path === path) {
                refreshCatalog(data);
            } else {
                switchLibrary(data);
            }
        });
    }, [write, fail, blocked, connected, path, refreshCatalog, switchLibrary]);
    const existingLibrary = React.useCallback(async () => {
        await write(async () => {
            const selected = await invoke<Library | null>("choose_library", { create: false });
            if (selected) {
                switchLibrary(selected);
            }
        });
    }, [write, switchLibrary]);

    return { reload, existingLibrary };
}
