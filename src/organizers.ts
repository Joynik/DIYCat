import { bins } from "./catalog";
import { type Entry, reference } from "./ledger";

export type Organizer = { name: string; rows: number; columns: number; bins: string[] };
export const dimensions = Array.from({ length: 12 }, (_, i) => String(i + 1));
export const emptyOrganizer = (): Organizer => ({
    name: "",
    rows: 2,
    columns: 6,
    bins: Array<string>(12).fill(""),
});
export function layoutRecord(entries: Entry[]) {
    return entries.find((e) => e.kind === "reference" && e.name === "organizers");
}
export function binMatch(entries: Entry[], location: string) {
    if (!location) {
        return null;
    }
    const row = layoutRecord(entries);
    if (!row && /^[A-Z]-(0[1-9]|1[0-2])$/.test(location)) {
        const name = location[0];
        return {
            cabinet: {
                name,
                rows: 2,
                columns: 6,
                bins: Array.from(
                    { length: 12 },
                    (_, i) => name + "-" + String(i + 1).padStart(2, "0"),
                ),
            },
            index: Number(location.slice(2)) - 1,
            legacy: true,
        };
    }
    for (const cabinet of row?.organizers ?? []) {
        const index = cabinet.bins.indexOf(location);
        if (index !== -1) {
            return { cabinet, index, legacy: false };
        }
    }
    return null;
}
export function storageChoices(entries: Entry[], current: string) {
    const row = layoutRecord(entries);
    return Array.from(
        new Set(
            [
                ...reference(entries, "locations", row ? [] : bins),
                ...(row?.organizers ?? []).flatMap((o) => o.bins),
                current,
            ].filter(Boolean),
        ),
    );
}
export function resizeOrganizer(o: Organizer, rows: number, columns: number): Organizer | null {
    if (![rows, columns].every((n) => Number.isInteger(n) && n > 0 && n <= 12)) {
        return null;
    }
    const next = Array<string>(rows * columns).fill("");
    for (const [i, code] of o.bins.entries()) {
        if (!code) {
            continue;
        }
        const r = Math.floor(i / o.columns),
            c = i % o.columns;
        if (r >= rows || c >= columns) {
            return null;
        }
        next[r * columns + c] = code;
    }
    return { ...o, rows, columns, bins: next };
}
export function layoutIssue(layout: Organizer[]) {
    const names = new Set<string>(),
        codes = new Set<string>();
    for (const o of layout) {
        const key = o.name.toLowerCase();
        if (!key || o.name !== o.name.trim() || o.name.length > 120 || names.has(key)) {
            return "name";
        }
        names.add(key);
        for (const code of o.bins) {
            if (!code) {
                continue;
            }
            const value = code.toLowerCase();
            if (code !== code.trim() || code.length > 120 || codes.has(value)) {
                return "location";
            }
            codes.add(value);
        }
    }
    return null;
}
