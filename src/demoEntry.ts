import type { Part } from "./catalog";
import { categoryKey, type Entry } from "./ledger";

export function demoEntry(
    entry: Entry,
    prior: Entry | undefined,
    entries: Entry[],
    parts: Part[],
    names: string[],
    paths: Map<string, Entry[]>,
) {
    const saved = {
        ...entry,
        name: entry.name.trim(),
        id: prior?.id ?? entries.reduce((n, row) => Math.max(n, row.id + 1), 1),
        revision: entry.revision + 1,
    };
    if (saved.kind === "category" && prior?.name !== saved.name) {
        delete saved.categoryKey;
        const used = new Set(names.map((k) => k.toLowerCase()));
        if (used.has(saved.name.toLowerCase())) {
            saved.categoryKey = saved.name + " [#" + saved.id + "]";
            while (used.has(saved.categoryKey.toLowerCase())) {
                saved.categoryKey += "#";
            }
        }
    }

    if (prior?.kind !== "category") {
        return { saved, parts };
    }
    const renames = saved.fieldRenames;
    saved.fieldRenames = {};
    const changingFields = Object.keys(renames).length > 0;
    const from = categoryKey(prior);
    const to = categoryKey(saved);
    if (!changingFields && from === to) {
        return { saved, parts };
    }

    const rename = (map: Record<string, string>) =>
        Object.fromEntries(
            Object.entries(map).map(([key, value]) => [
                Object.hasOwn(renames, key) ? renames[key] : key,
                value,
            ]),
        );
    const updated = parts.map((part) => {
        const direct = part.category === from;
        if (
            !direct &&
            !(changingFields && paths.get(part.category)?.some((row) => row.id === prior.id))
        ) {
            return part;
        }
        const next = {
            ...part,
            category: direct ? to : part.category,
            revision: part.revision + 1,
        };
        if (!changingFields) {
            return next;
        }
        return {
            ...next,
            values: rename(part.values),
            units: rename(part.units),
            signBefore: rename(part.signBefore),
            signAfter: rename(part.signAfter),
        };
    });
    return { saved, parts: updated };
}
