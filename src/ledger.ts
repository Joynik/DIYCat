import type { CardAssets } from "./cardAssets";
import type { Part } from "./catalog";
import type { Organizer } from "./organizers";
import type { Rules } from "./specs";
export type Kind = "project" | "purchase" | "expense" | "category" | "note" | "reference";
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
    paid: null as number | null,
    currency: "UAH",
    rate: 10000,
    seller: "",
    sellerUrl: "",
    lineId: "",
    url: "",
    delivery: "",
    tracking: "",
};
export type Line = typeof emptyLine;
export function emptyEntry(kind: Kind) {
    const today = new Date();
    return {
        updatedAt: null as number | null,
        createdAt: null as number | null,
        kind,
        inactive: false,
        slug: "",
        defaultValue: "",
        receipts: [] as string[],
        colors: {} as Record<string, string>,
        labels: {} as Record<string, string>,
        categoryOrder: 0,
        fieldRenames: {} as Record<string, string>,
        id: -1,
        revision: 0,
        name: "",
        group: "",
        notes: "",
        photos: [] as string[],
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
export type Entry = ReturnType<typeof emptyEntry> &
    CardAssets & {
        categoryKey?: string;
        organizers?: Organizer[];
    };
export function categoryKey(row: { name: string; categoryKey?: string }) {
    return row.categoryKey ?? row.name;
}
export function siblingConflict(entries: Entry[], row: Entry) {
    return entries.some(
        (other) =>
            other.kind === "category" &&
            other.id !== row.id &&
            (other.parent ?? null) === (row.parent ?? null) &&
            other.name.toLowerCase() === row.name.trim().toLowerCase(),
    );
}
export function receiptStages(entries: Entry[]) {
    return entries.find((e) => e.kind === "reference" && e.name === "purchases")?.receipts ?? [];
}
export function delta(entry: Entry, receipts: string[] = []) {
    if (entry.kind === "expense") {
        return -1;
    }
    return entry.kind === "purchase" &&
        (entry.status === "received" || receipts.includes(entry.status))
        ? 1
        : 0;
}
export function applyMovement(
    parts: Part[],
    prior: Entry | undefined,
    next: Entry,
    entries: Entry[] = [],
) {
    if (
        next.kind !== "purchase" &&
        next.kind !== "expense" &&
        !(next.kind === "reference" && next.name === "purchases")
    ) {
        return parts;
    }
    const amounts = new Map<number, number>();
    const receipts = receiptStages(entries);
    function add(record: Entry, sign: number, movement = delta(record, receipts)) {
        for (const line of record.lines) {
            amounts.set(
                line.component,
                (amounts.get(line.component) ?? 0) + line.quantity * movement * sign,
            );
        }
    }
    if (next.kind === "reference" && next.name === "purchases") {
        for (const order of entries) {
            if (order.kind === "purchase") {
                add(order, 1, delta(order, next.receipts) - delta(order, receipts));
            }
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
export function lineKopecks(row: Line, rates?: Record<string, number>) {
    const quote = rates?.[row.currency];
    const paid = typeof row.paid === "number" && (!quote || row.currency === "UAH");
    const amount = paid ? row.paid! : row.amount;
    const rate = paid ? 10000 : quote || row.rate;
    if (![row.quantity, amount, rate].every((v) => Number.isSafeInteger(v) && v >= 0)) {
        return Number.NaN;
    }
    const value = (BigInt(row.quantity) * BigInt(amount) * BigInt(rate) + 5000n) / 10000n;
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : Number.NaN;
}
export function total(entry: Entry, rates?: Record<string, number>) {
    return entry.lines.reduce((sum, row) => sum + lineKopecks(row, rates), 0) / 100;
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
        paths.set(categoryKey(row), path);
    }
    const branches = Array.from(paths.entries());
    branches.sort(([, a], [, b]) => {
        for (let i = 0; i < Math.min(a.length, b.length); i++) {
            const x = a[i],
                y = b[i];
            if (x.id !== y.id) {
                return (
                    (x.categoryOrder || Infinity) - (y.categoryOrder || Infinity) ||
                    x.name.localeCompare(y.name) ||
                    x.id - y.id
                );
            }
        }
        return a.length - b.length;
    });
    return new Map(branches);
}
export function nestedBranches(rows: Entry[]) {
    const parents = new Set(rows.map((row) => row.parent));
    return new Set(
        rows.filter((row) => row.parent !== null && parents.has(row.id)).map((row) => row.id),
    );
}
export function categoryLabel(path: Entry[] | undefined) {
    return path?.map((row) => row.name).join(" › ");
}
// Older local cards can predate editable categories. Preserve their field names in memory.
export function localFields(
    entries: Entry[],
    parts: Part[],
    paths = categoryPaths(entries),
): Record<string, string[]> {
    const schema = new Map<string, Set<string>>();
    for (const [name, path] of paths) {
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

export const referenceLabels = {
    units: ["Measurement units", "Единицы измерения", "Одиниці вимірювання"],
    signs: ["Number signs", "Знаки для чисел", "Знаки для чисел"],
    separators: ["Range separators", "Разделители диапазонов", "Роздільники діапазонів"],
    makers: ["Manufacturers", "Производители", "Виробники"],
    ports: ["Interfaces", "Интерфейсы", "Інтерфейси"],
    locations: ["Storage locations", "Места хранения", "Місця зберігання"],
    stores: ["Stores", "Магазины", "Магазини"],
    carriers: ["Delivery services", "Службы доставки", "Служби доставки"],
    groups: ["Project groups", "Группы проектов", "Групи проєктів"],
} satisfies Record<string, [string, string, string]>;
export type ReferenceKey = keyof typeof referenceLabels;
export function reference(entries: Entry[], name: ReferenceKey, fallback: string[] = []) {
    return entries.find((e) => e.kind === "reference" && e.name === name)?.fields ?? fallback;
}

export function filterChoices(configured: string[], used: string[]) {
    const extras = Array.from(new Set(used.filter(Boolean)));
    extras.sort();
    return Array.from(new Set([...configured.filter(Boolean), ...extras]));
}

export function parseList(text: string) {
    const items = text
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
    return items.some((s) => Array.from(s).length > 120) ||
        new Set(items.map((s) => s.toLowerCase())).size !== items.length
        ? null
        : items;
}

const statusDefaults = {
    components: ["Standard", "Archived"],
    purchases: ["ordered", "in_transit"],
    projects: ["idea", "planned", "in_progress", "completed", "archived"],
};
export type StatusKind = keyof typeof statusDefaults;
export function statusOptions(entries: Entry[], key: StatusKind, current?: string) {
    const values = entries.find((e) => e.kind === "reference" && e.name === key)?.fields;
    const options = values?.length ? values : statusDefaults[key];
    return current && !options.includes(current) ? [...options, current] : options;
}

export function preferred(entries: Entry[], key: StatusKind | "separators") {
    const row = entries.find((e) => e.kind === "reference" && e.name === key);
    if (row?.defaultValue && row.fields.includes(row.defaultValue)) {
        return row.defaultValue;
    }
    return key === "separators" ? (row?.fields[0] ?? "…") : statusOptions(entries, key)[0];
}
export function purchaseStatuses(entries: Entry[], current?: string) {
    return Array.from(new Set([...statusOptions(entries, "purchases", current), "received"]));
}
export function copyPosition(lines: Line[], index: number, source = lines[index]) {
    const next = lines.slice();
    next.splice(index + 1, 0, { ...source, lineId: crypto.randomUUID() });
    return next;
}

export function journalDefaults(kind: Kind) {
    return {
        group: "",
        search: "",
        activity: "",
        stage: "",
        project: "",
        sort:
            kind === "category"
                ? "tree"
                : kind === "project"
                  ? "name"
                  : kind === "purchase"
                    ? "id"
                    : "date",
        desc: kind !== "project",
        page: 1,
        size: 25,
    };
}
export function journalRows(
    rows: Entry[],
    projects: Map<number, string>,
    q: ReturnType<typeof journalDefaults>,
    hidden?: Set<number>,
    searchFields: "text" | "catalog" = "text",
) {
    const query = q.search.trim().toLowerCase();
    const filtered = rows.filter(
        (e) =>
            (!!query || !!q.activity || !hidden?.has(e.id)) &&
            (!query ||
                e.name.toLowerCase().includes(query) ||
                (e.kind === "expense" &&
                    projects
                        .get(e.project ?? -1)
                        ?.toLowerCase()
                        .includes(query)) ||
                (e.kind !== "category" &&
                    (searchFields === "catalog" ? [e.group, e.number, e.notes] : [e.notes]).some(
                        (field) => field.toLowerCase().includes(query),
                    ))) &&
            (!q.activity || e.inactive === (q.activity === "inactive")) &&
            (!q.group || e.group === q.group) &&
            (!q.stage || e.status === q.stage) &&
            (!q.project || String(e.project) === q.project),
    );
    const value = (e: Entry) => {
        switch (q.sort) {
            case "project":
                return projects.get(e.project ?? -1) ?? "";
            case "activity":
                return Number(!e.inactive);
            case "positions":
                return e.lines.length;
            case "name":
                return e.name;
            case "group":
                return e.group;
            case "number":
                return e.number;
            case "status":
                return e.status;
            case "notes":
                return e.notes;
            case "date":
                return e.date;
            default:
                return e.id;
        }
    };
    const collator = new Intl.Collator(undefined, { numeric: true });
    if (q.sort !== "tree") {
        filtered.sort((a, b) => {
            const x = value(a),
                y = value(b);
            const order =
                typeof x === "number" && typeof y === "number"
                    ? x - y
                    : collator.compare(String(x), String(y));
            return (q.desc ? -order : order) || b.id - a.id;
        });
    }
    const counts = new Map<string, number>();
    let positions = 0;
    let active = 0;
    for (const e of filtered) {
        if (!e.inactive) {
            active++;
        }
        positions += e.lines.length;
        if (e.status) {
            counts.set(e.status, (counts.get(e.status) ?? 0) + 1);
        }
    }
    const pages = Math.max(1, Math.ceil(filtered.length / q.size));
    const page = Math.min(pages, q.page);
    return {
        counts,
        active,
        positions,
        total: filtered.length,
        page,
        pages,
        visible: filtered.slice((page - 1) * q.size, page * q.size),
    };
}

// A gap is the insertion point before a row, or rows.length at the end.
export function moveNote<T extends { id: number }>(rows: T[], id: number, gap: number) {
    const source = rows.findIndex((row) => row.id === id);
    if (source < 0 || gap < 0 || gap > rows.length || source === gap || source + 1 === gap) {
        return rows;
    }
    const next = rows.slice();
    next.splice(source, 1);
    next.splice(gap > source ? gap - 1 : gap, 0, rows[source]);
    return next;
}

export type Placement = "before" | "inside" | "after";
export function planCategoryMove(
    entries: Entry[],
    source: number,
    target: number | null,
    placement: Placement,
) {
    const paths = Array.from(categoryPaths(entries).values());
    const rows = paths.map((path) => path[path.length - 1]);
    const moving = rows.find((row) => row.id === source);
    const destination = paths.find((path) => path.at(-1)?.id === target);
    if (
        !moving ||
        (target !== null && !destination) ||
        destination?.some((row) => row.id === source)
    ) {
        return null;
    }
    const parent = placement === "inside" ? target : (destination?.at(-1)?.parent ?? null);
    const siblings = rows
        .filter((row) => (row.parent ?? null) === parent && row.id !== source)
        .map((row) => row.id);
    const at =
        target === null || placement === "inside"
            ? siblings.length
            : siblings.indexOf(target) + Number(placement === "after");
    siblings.splice(at, 0, source);
    return { source, parent, siblings, revisions: rows.map((row) => [row.id, row.revision]) };
}
export type CategoryMove = NonNullable<ReturnType<typeof planCategoryMove>>;

export function projectSnapshot(project: Entry) {
    return project.lines.map(({ component, quantity }) => ({ ...emptyLine, component, quantity }));
}

export function overview(entries: Entry[]) {
    const projects = entries.filter((e) => e.kind === "project");
    const receipts = receiptStages(entries);
    const pending = entries.filter((e) => e.kind === "purchase" && !delta(e, receipts));
    pending.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    return {
        projects: projects.length,
        pending: pending.length,
        pendingTotal: pending.reduce((sum, e) => sum + total(e), 0),
        working: projects.filter((e) => !e.inactive && e.status === "in_progress"),
        planned: projects.filter((e) => !e.inactive && e.status === "planned"),
        recent: pending.slice(0, 4),
    };
}

export function treePage(matches: Entry[], paths: Map<string, Entry[]>) {
    const result = new Map<number, Entry>();
    for (const row of matches) {
        if (row.id >= 0) {
            for (const node of paths.get(categoryKey(row)) ?? []) {
                result.set(node.id, node);
            }
        }
        result.set(row.id, row);
    }
    return Array.from(result.values());
}
export function categoryTotals(parts: Part[], paths: Map<string, Entry[]>) {
    const totals = new Map<number, number>();
    for (const part of parts) {
        for (const node of paths.get(part.category) ?? []) {
            totals.set(node.id, (totals.get(node.id) ?? 0) + 1);
        }
    }
    return totals;
}
export function inventory(parts: Part[]) {
    const shortage: Part[] = [];
    let activeCards = 0,
        units = 0,
        low = 0,
        empty = 0;
    for (const p of parts) {
        units += p.stock;
        if (p.active) {
            activeCards++;
        }
        if (p.stock < 5 && p.active && (shortage.length < 5 || p.stock < shortage[4].stock)) {
            const i = shortage.findIndex((row) => row.stock > p.stock);
            shortage.splice(i < 0 ? shortage.length : i, 0, p);
            if (shortage.length > 5) {
                shortage.pop();
            }
        }
        if (p.stock === 0) {
            empty++;
        } else if (p.stock < 5) {
            low++;
        }
    }
    return { activeCards, units, low, empty, shortage, available: parts.length - low - empty };
}

export function projectStock(entry: Entry, index: ReadonlyMap<number, Part>) {
    const needed = new Map<number, number>();
    for (const line of entry.lines) {
        needed.set(line.component, (needed.get(line.component) ?? 0) + line.quantity);
    }
    const missing = Array.from(needed, ([component, count]) => ({
        component,
        quantity: count - (index.get(component)?.stock ?? 0),
    })).filter((line) => line.quantity > 0);
    return { missing, ready: needed.size - missing.length, count: needed.size };
}
