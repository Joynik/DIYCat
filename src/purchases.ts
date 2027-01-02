import { type Part, partIndex } from "./catalog";
import { categoryKey, categoryPaths, type Entry, type Line, lineKopecks } from "./ledger";

export type Item = { order: Entry; line: Line; part: Part; index: number };
export function purchaseItems(entries: Entry[], parts: Part[]) {
    const byId = partIndex(parts);
    const result: Item[] = [];
    for (const order of entries) {
        if (order.kind !== "purchase") {
            continue;
        }
        order.lines.forEach((line, index) => {
            const part = byId.get(line.component);
            if (part) {
                result.push({ order, line, part, index });
            }
        });
    }
    return result;
}
export const filters = {
    search: "",
    category: "",
    store: "",
    carrier: "",
    stage: "",
    sort: "date",
    desc: true,
};
// Keep editing indexes tied to the draft, even when the same part occurs twice.
export function draftIndexes(order: Entry, parts: Part[], sort: string, desc: boolean) {
    if (!sort) {
        return order.lines.map((_, i) => i);
    }
    const items = purchaseItems([order], parts);
    if (items.length !== order.lines.length) {
        return order.lines.map((_, i) => i);
    }
    return filterItems(items, [], { ...filters, sort, desc }).map((item) => item.index);
}
export function filterItems(items: Item[], entries: Entry[], q: typeof filters) {
    const paths = categoryPaths(entries);
    const query = q.search.trim().toLowerCase();
    const pick = ({ order, line, part }: Item) => {
        switch (q.sort) {
            case "product":
                return part.name;
            case "category":
                return part.category;
            case "order":
                return order.id;
            case "seller":
                return line.seller;
            case "store":
                return order.group;
            case "uah":
                return typeof line.paid !== "number" ? line.amount * line.rate : line.paid * 10000;
            case "foreign":
                return line.amount;
            case "quantity":
                return line.quantity;
            case "carrier":
                return line.delivery;
            case "tracking":
                return line.tracking;
            default:
                return order.date;
        }
    };
    const filtered = items.filter(
        ({ order, line, part }) =>
            (!q.category ||
                part.category === q.category ||
                paths.get(part.category)?.some((e) => categoryKey(e) === q.category)) &&
            (!q.store || order.group === q.store) &&
            (!q.carrier || line.delivery === q.carrier) &&
            (!q.stage || order.status === q.stage) &&
            (!query ||
                [
                    part.name,
                    part.full,
                    part.article,
                    part.model,
                    order.name,
                    order.number,
                    order.group,
                    line.seller,
                    line.tracking,
                ].some((s) => s.toLowerCase().includes(query))),
    );
    filtered.sort((a, b) => {
        const x = pick(a),
            y = pick(b);
        return (
            (q.desc ? -1 : 1) *
            (typeof x === "number" && typeof y === "number"
                ? x - y
                : String(x).localeCompare(String(y), undefined, { numeric: true }))
        );
    });
    return filtered;
}

// Imported orders may omit line IDs or reuse them for different sellers.
export function purchaseDraftLines(lines: Line[]) {
    const seen = new Set<string>();
    return lines.map((line) => {
        if (line.lineId && !seen.has(line.lineId)) {
            seen.add(line.lineId);
            return line;
        }
        const lineId = crypto.randomUUID();
        seen.add(lineId);
        return Object.assign({}, line, { lineId });
    });
}

export function comparePrices(rows: Item[]) {
    type Offer = Item & { unit: number | null };
    const groups = new Map<number, { part: Part; offers: Offer[] }>();
    for (const item of rows) {
        const { part, line } = item;
        const group = groups.get(part.id) ?? { part, offers: [] as Offer[] };
        const unit = lineKopecks({ ...line, quantity: 1 });
        group.offers.push({ ...item, unit: Number.isFinite(unit) && unit > 0 ? unit : null });
        groups.set(part.id, group);
    }
    for (const { offers } of groups.values()) {
        offers.sort((a, b) => (a.unit ?? Infinity) - (b.unit ?? Infinity));
    }
    return [...groups.values()].map(({ part, offers }) => {
        const min = offers[0].unit;
        const best =
            min !== null && offers.some(({ unit }) => unit !== null && unit > min) ? min : null;
        return { part, offers, best };
    });
}
