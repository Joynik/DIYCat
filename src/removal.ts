import type { Part } from "./catalog";
import { categoryKey, delta, type Entry, receiptStages } from "./ledger";

export function reviewRemoval(record: Part | Entry, entries: Entry[], parts: Part[]) {
    const { id, revision, name } = record;
    const kind = "kind" in record ? record.kind : "component";
    if (kind === "reference") {
        throw Error("Unsupported record");
    }
    const linked =
        kind === "component"
            ? entries.filter((e) => e.lines.some((line) => line.component === id))
            : kind === "project"
              ? entries.filter((e) => e.kind === "expense" && e.project === id)
              : kind === "category"
                ? entries.filter((e) => e.kind === "category" && e.parent === id)
                : [];
    const cards =
        kind === "category" ? parts.filter((p) => p.category === categoryKey(record)) : [];
    const changes = new Map<number, number>();
    const movement = "kind" in record ? delta(record, receiptStages(entries)) : 0;
    if ("kind" in record && movement !== 0) {
        for (const row of record.lines) {
            changes.set(row.component, (changes.get(row.component) ?? 0) + movement * row.quantity);
        }
    }
    const stock = parts
        .filter((p) => changes.has(p.id))
        .map((p) => ({
            id: p.id,
            name: p.name,
            before: p.stock,
            after: p.stock - (changes.get(p.id) ?? 0),
        }));
    const blocked =
        (kind === "expense" && !changes.size) ||
        cards.length > 0 ||
        linked.length > 0 ||
        stock.length !== changes.size ||
        stock.some((s) => s.after < 0);
    return { name, kind, id, revision, linked, cards, stock, blocked };
}
export type Review = ReturnType<typeof reviewRemoval>;
export function removeDemo(review: Review, entries: Entry[], parts: Part[]) {
    if (review.blocked) {
        throw Error("Blocked removal");
    }
    if (review.kind === "component") {
        return { parts: parts.filter((p) => p.id !== review.id), entries };
    }
    const balances = new Map(review.stock.map((row) => [row.id, row.after]));
    return {
        entries: entries.filter((e) => e.id !== review.id),
        parts: parts.map((p) => ({ ...p, stock: balances.get(p.id) ?? p.stock })),
    };
}
