import type { Part } from "./catalog";
import { categoryKey, categoryPaths, type Entry, type Line } from "./ledger";

export type Item = { order: Entry; line: Line; part: Part; index: number };
export function purchaseItems(entries: Entry[], parts: Part[]) {
    const byId = new Map(parts.map((p) => [p.id, p]));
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
