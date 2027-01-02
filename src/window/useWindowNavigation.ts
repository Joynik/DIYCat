import * as React from "react";
import { useState } from "react";

import type { Part } from "../catalog";
import { layout } from "../navigation";
import type { Library } from "../storage";
import type { LibrarySession } from "./useLibrarySession";
import type { CatalogState } from "./useWindowCatalog";

export type WindowNavigation = ReturnType<typeof useWindowNavigation>;
export function useWindowNavigation({ activate }: LibrarySession, { browse }: CatalogState) {
    const { reset, select, setDesc } = browse;
    const [{ page, journal, settings }, navigate] = React.useReducer(layout, {
        page: 1,
        journal: null,
        settings: null,
    });
    const selectTab = React.useCallback((tab: string | null) => {
        if (tab) {
            navigate({ tab });
        }
    }, []);
    const workspacePage = journal ?? page;
    const [editing, markEditing] = useState(false);
    const [generation, restart] = useState(0);
    const [pendingPage, requestPage] = useState<number | null>(null);
    const [draft, edit] = useState<Part | null>(null);
    const focusPart = React.useCallback(
        (value: number) => {
            reset();
            select(value);
            navigate(1);
        },
        [reset, select],
    );
    const openEditor = React.useCallback((part: Part | null) => {
        navigate("reset");
        edit(part);
    }, []);
    const editLinked = React.useCallback(
        (part: Part) => {
            reset();
            select(part.id);
            openEditor(part);
        },
        [reset, select, openEditor],
    );
    const [csvScope, setScope] = useState<"products" | "card" | "categories" | null>(null);
    const openCategories = React.useCallback(() => {
        setScope("categories");
        navigate({ tab: "csv" });
    }, []);
    const openProducts = React.useCallback(() => {
        setScope("products");
        navigate({ tab: "csv" });
    }, []);
    const keepEditing = React.useCallback(() => requestPage(null), []);
    const leave = React.useCallback(() => {
        if (pendingPage !== null) {
            edit(null);
            markEditing(false);
            restart((v) => v + 1);
            setScope(null);
            navigate(pendingPage);
            requestPage(null);
        }
    }, [pendingPage]);

    const openCardCsv = React.useCallback(() => {
        setScope("card");
        navigate({ tab: "csv" });
    }, []);
    const go = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => {
            const to = Number(event.currentTarget.value);
            if (to === 9 && page === 9) {
                return;
            }
            if (draft || editing) {
                requestPage(to);
            } else {
                setScope(null);
                navigate(to);
            }
        },
        [draft, editing, page],
    );
    const cancelEdit = React.useCallback(() => edit(null), []);
    const switchLibrary = React.useCallback(
        (selected: Library) => {
            setDesc(true);
            activate(selected);
            setScope(null);
            navigate("reset");
            reset();
            select(selected.parts[0]?.id ?? 0);
        },
        [activate, reset, select, setDesc],
    );

    return {
        page,
        journal,
        settings,
        navigate,
        selectTab,
        workspacePage,
        editing,
        markEditing,
        generation,
        pendingPage,
        keepEditing,
        leave,
        go,
        csvScope,
        openCategories,
        openProducts,
        openCardCsv,
        focusPart,
        draft,
        edit,
        openEditor,
        editLinked,
        cancelEdit,
        switchLibrary,
    };
}
