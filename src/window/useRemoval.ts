import { invoke } from "@tauri-apps/api/core";
import * as React from "react";
import { useState } from "react";

import { removedNotice } from "../notices";
import { removeDemo, type Review, reviewRemoval } from "../removal";
import type { AskRemoval } from "../RemovalDialog";
import type { Library } from "../storage";
import type { Translate } from "../ui";
import type { LibrarySession } from "./useLibrarySession";

export function useRemoval(session: LibrarySession, select: (id: number) => void, t: Translate) {
    const {
        busy,
        write,
        connected,
        entries,
        parts,
        path,
        acceptRevision,
        setEntries,
        setParts,
        notify,
    } = session;
    const [review, setReview] = useState<(Review & { afterRemoval?: () => void }) | null>(null);
    const askRemoval = React.useCallback<AskRemoval>(
        (record, afterRemoval) =>
            setReview({ ...reviewRemoval(record, entries, parts), afterRemoval }),
        [entries, parts],
    );
    const cancelRemoval = React.useCallback(() => {
        if (!busy) {
            setReview(null);
        }
    }, [busy]);
    const confirmRemoval = React.useCallback(async () => {
        if (!review || busy || review.blocked) {
            return;
        }
        await write(async () => {
            const { kind, id: recordId, revision, stock } = review;
            const request = {
                kind,
                id: recordId,
                revision,
                balances: Object.fromEntries(stock.map((row) => [row.id, row.before])),
            };
            const updated = connected
                ? await invoke<Library>("remove_record", { uuid: connected, path, request })
                : removeDemo(review, entries, parts);
            if ("revision" in updated && typeof updated.revision === "string") {
                acceptRevision(updated.revision);
            }
            setEntries(updated.entries);
            setParts(updated.parts);
            review.afterRemoval?.();
            notify({ message: removedNotice(review, entries, t) });
            if (kind === "component") {
                select(updated.parts[0]?.id ?? 0);
            }
        }, "reload");
        setReview(null);
    }, [
        notify,
        write,
        acceptRevision,
        setEntries,
        setParts,
        review,
        busy,
        connected,
        entries,
        parts,
        path,
        select,
        t,
    ]);

    return { review, askRemoval, cancelRemoval, confirmRemoval };
}
