import type { Part } from "./catalog";
import { categoryKey, type Entry, type Line, lineKopecks } from "./ledger";

export function pickerParts(
    parts: Part[],
    paths: Map<string, Entry[]>,
    category: string,
    used: Set<number>,
) {
    return parts.filter(
        (p) =>
            !used.has(p.id) &&
            (!category ||
                p.category === category ||
                paths.get(p.category)?.some((node) => categoryKey(node) === category)),
    );
}
export function replacePart(
    lines: Line[],
    index: number,
    component: number,
    duplicates: boolean,
    source = lines[index],
) {
    if (!lines[index] || (!duplicates && lines.some((line) => line.component === component))) {
        return lines;
    }
    return lines.map((line, i) => (i === index ? Object.assign({}, source, { component }) : line));
}
export function formatDimension(value: string) {
    if (!/^\d+[.,]\d+$/.test(value)) {
        return value;
    }
    return value.replace(/0+$/, "").replace(/[.,]$/, "");
}
export function webLink(value: string) {
    if (!value) {
        return true;
    }
    try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
    } catch {
        return false;
    }
}

export function minorUnits(text: string, digits: 2 | 4) {
    const raw = text.trim();
    if (!/^\d{1,16}(?:[.,]\d*)?$/.test(raw)) {
        return undefined;
    }
    const [whole, fraction = ""] = raw.replace(",", ".").split(".");
    if (fraction.length > digits) {
        return undefined;
    }
    const parsed = Number(whole + fraction.padEnd(digits, "0"));
    return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export function invalidLines(kind: Entry["kind"], rows: Line[]) {
    if (rows.some((row) => !Number.isSafeInteger(row.quantity) || row.quantity < 1)) {
        return true;
    }
    if (kind !== "purchase") {
        return kind === "expense" && rows.length === 0;
    }
    return (
        rows.some((row) => row.rate <= 0 && typeof row.paid !== "number") ||
        !Number.isSafeInteger(rows.reduce((sum, row) => sum + lineKopecks(row), 0))
    );
}

// External orders can reuse a line ID, including for multiple offers of the same part.
export function displayLines(lines: Line[]) {
    const counts = new Map<string, number>();
    return lines.map((line) => {
        const base = line.component + ":" + (line.lineId || "");
        const occurrence = counts.get(base) ?? 0;
        counts.set(base, occurrence + 1);
        return { line, key: base + ":" + occurrence };
    });
}
