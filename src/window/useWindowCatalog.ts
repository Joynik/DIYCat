import * as React from "react";

import { fields } from "../catalog";
import { useCatalog } from "../ComponentBrowser";
import { categoryLabel, categoryPaths, filterChoices, localFields, statusOptions } from "../ledger";
import { inheritedRules } from "../specs";
import { stageName } from "../Stage";
import { type Translate, translate } from "../ui";
import type { LibrarySession } from "./useLibrarySession";
export type CatalogState = ReturnType<typeof useWindowCatalog>;
export function useWindowCatalog({ entries, parts, connected }: LibrarySession, t: Translate) {
    const paths = React.useMemo(() => categoryPaths(entries), [entries]);
    const rules = React.useMemo(
        () => new Map(Array.from(paths, ([key, branch]) => [key, inheritedRules(branch)])),
        [paths],
    );
    const definitions = React.useMemo(
        () => ({
            ...(!connected ? fields : {}),
            ...localFields(entries, connected ? parts : [], paths),
        }),
        [connected, entries, parts, paths],
    );
    const names = React.useMemo(() => Object.keys(definitions), [definitions]);
    const choices = React.useMemo(() => {
        const statuses = filterChoices(
            statusOptions(entries, "components"),
            parts.map((p) => p.status),
        );
        const option = (value: string) => ({ value, label: translate(t, value) });
        return [
            names.map((value) => ({
                value,
                label: categoryLabel(paths.get(value)) ?? (connected ? value : translate(t, value)),
            })),
            statuses.map((value) => ({ value, label: stageName(entries, "components", value, t) })),
            ["Active", "Inactive"].map(option),
            ["Available", "Healthy", "Low stock", "Out of stock"].map(option),
        ];
    }, [entries, parts, t, names, paths, connected]);
    const browse = useCatalog(parts, paths, !!connected);

    return { browse, paths, names, definitions, rules, choices };
}
