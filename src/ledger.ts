import type { Part } from "./catalog";
import type { Rules } from "./specs";
export type Kind = "project" | "purchase" | "expense" | "category" | "note";
export const sections: Record<number, Kind> = {
    2: "category",
    3: "project",
    4: "purchase",
    5: "expense",
    6: "note",
};
export const emptyLine = {
    component: -1,
    quantity: 1,
    amount: 0,
    currency: "UAH",
    rate: 10000,
    seller: "",
    url: "",
    delivery: "",
    tracking: "",
};
export type Line = typeof emptyLine;
export function emptyEntry(kind: Kind) {
    const today = new Date();
    return {
        kind,
        id: -1,
        revision: 0,
        name: "",
        group: "",
        notes: "",
        date: new Date(today.getTime() - today.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10),
        status: kind === "purchase" ? "ordered" : kind === "project" ? "idea" : "",
        number: "",
        parent: null as number | null,
        project: null as number | null,
        rules: {} as Rules,
        fields: [] as string[],
        lines: [] as Line[],
    };
}
export type Entry = ReturnType<typeof emptyEntry>;
export function delta(entry: Entry) {
    if (entry.kind === "expense") {
        return -1;
    }
    return entry.kind === "purchase" && entry.status === "received" ? 1 : 0;
}
export function applyMovement(parts: Part[], prior: Entry | undefined, next: Entry) {
    const amounts = new Map<number, number>();
    function add(record: Entry, sign: number) {
        for (const line of record.lines) {
            amounts.set(
                line.component,
                (amounts.get(line.component) ?? 0) + line.quantity * delta(record) * sign,
            );
        }
    }
    if (prior) {
        add(prior, -1);
    }
    add(next, 1);
    return parts.map((part) => {
        const amount = amounts.get(part.id);
        if (!amount) {
            return part;
        }
        const changed = { ...part, stock: part.stock + amount };
        return changed;
    });
}
export function total(entry: Entry, rates?: Record<string, number>) {
    return (
        entry.lines.reduce(
            (sum, row) =>
                sum +
                Math.round(
                    (row.quantity * row.amount * (rates?.[row.currency] ?? row.rate)) / 10000,
                ),
            0,
        ) / 100
    );
}

export function categoryPaths(entries: Entry[]) {
    const rows = entries.filter((e) => e.kind === "category");
    const byId = new Map(rows.map((row) => [row.id, row]));
    const paths = new Map<string, Entry[]>();
    for (const row of rows) {
        const path: Entry[] = [];
        const seen = new Set<number>();
        let current: Entry | undefined = row;
        while (current && !seen.has(current.id)) {
            seen.add(current.id);
            path.push(current);
            current = current.parent ? byId.get(current.parent) : undefined;
        }
        path.reverse();
        paths.set(row.name, path);
    }
    return paths;
}
export function categoryLabel(path: Entry[] | undefined) {
    return path?.map((row) => row.name).join(" › ");
}
// Older local cards can predate editable categories. Preserve their field names in memory.
export function localFields(entries: Entry[], parts: Part[]): Record<string, string[]> {
    const schema = new Map<string, Set<string>>();
    for (const [name, path] of categoryPaths(entries)) {
        schema.set(name, new Set(path.flatMap((row) => row.fields)));
    }
    for (const part of parts) {
        const names = schema.get(part.category) ?? new Set<string>();
        for (const key of Object.keys(part.values)) {
            names.add(key);
        }
        schema.set(part.category, names);
    }
    return Object.fromEntries(Array.from(schema, ([name, keys]) => [name, Array.from(keys)]));
}
