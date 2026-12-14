import type { Part } from "./catalog";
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
        project: null as number | null,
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

// Older local cards can predate editable categories. Preserve their field names in memory.
export function localFields(entries: Entry[], parts: Part[]): Record<string, string[]> {
    const schema = new Map<string, Set<string>>();
    for (const row of entries) {
        if (row.kind === "category") {
            schema.set(row.name, new Set(row.fields));
        }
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
