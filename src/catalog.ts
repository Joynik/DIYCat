import type { CardAssets } from "./cardAssets";
import schema from "./demo-categories.json";
export const categories = Object.keys(schema);
export const bins = Array.from(
    { length: 36 },
    (_, i) => "ABC"[Math.floor(i / 12)] + "-" + String((i % 12) + 1).padStart(2, "0"),
);
export const blank = {
    id: -1,
    createdAt: null as number | null,
    updatedAt: null as number | null,
    revision: 0,
    slug: "",
    name: "",
    full: "",
    model: "",
    article: "",
    category: "",
    maker: "",
    location: "",
    stock: 0,
    active: true,
    status: "Standard",
    favorite: false,
    description: "",
    notes: "",
    specs: "",
    power: "",
    compatibilityNotes: "",
    storeUrl: "",
    width: "",
    length: "",
    height: "",
    signBefore: {} as Record<string, string>,
    signAfter: {} as Record<string, string>,
    units: {} as Record<string, string>,
    values: {} as Record<string, string>,
    photos: [] as string[],
    interfaces: [] as string[],
};
export type Part = typeof blank & CardAssets;
export function duplicatePart(source: Part): Part {
    return {
        ...source,
        createdAt: null,
        updatedAt: null,
        id: -1,
        revision: 0,
        slug: "",
        stock: 0,
        photos: [],
        ...(source.crops && { crops: [] }),
        ...(source.documents && { documents: [] }),
        favorite: false,
        signBefore: { ...source.signBefore },
        signAfter: { ...source.signAfter },
        units: { ...source.units },
        values: { ...source.values },
        interfaces: [...source.interfaces],
    };
}
export const fields: Record<string, string[]> = schema;
export const demo: Part[] = [
    ["ESP32 DevKit V1", "Espressif", 0, 12, "A-03", "USB", "ESP32-WROOM-32", "3.3", "4"],
    ["BME280", "Bosch", 1, 8, "B-01", "I²C,SPI", "1.71 – 3.6", "−40 – 85", "0 – 100", "300 – 1100"],
    ["Arduino Nano", "Arduino", 0, 15, "A-05", "USB", "ATmega328P", "5"],
    ["LM2596", "TI", 2, 10, "C-02", "", "4 – 40", "1.25 – 35"],
    ["OLED 0.96″", "SSD1306", 3, 20, "B-03", "I²C", "128 × 64", "0.96"],
    ["Raspberry Pi Pico", "Raspberry Pi", 0, 6, "A-04", "USB", "RP2040", "3.3", "2"],
    ["HC-SR04", "Generic", 1, 2, "B-02", "", "5"],
    ["WS2812B", "NeoPixel", 4, 25, "C-01", "", "3", "5"],
    ["Rotary encoder", "Generic", 5, 0, "A-06", "", "20"],
].map((row, id) => {
    const [name, maker, c, stock, location, ports, ...data] = row.map(String);
    const category = categories[+c];
    return Object.assign({}, blank, {
        id,
        name,
        maker,
        category,
        stock: +stock,
        location,
        model: name,
        active: id !== 8,
        status: id === 8 ? "Archived" : "Standard",
        interfaces: ports ? ports.split(",") : [],
        values: Object.fromEntries(data.map((v, i) => [fields[category][i], v])),
    });
});
export function matches(
    p: Part,
    q: string,
    filters: string[],
    favorites: boolean,
    path?: { name: string; categoryKey?: string }[],
) {
    const [category, status, activity, stock] = filters;
    return (
        (!favorites || p.favorite) &&
        (!category ||
            category === p.category ||
            path?.some((row) => (row.categoryKey ?? row.name) === category) === true) &&
        (!status || status === p.status) &&
        (!activity || p.active === (activity === "Active")) &&
        (!stock ||
            (stock === "Healthy"
                ? p.stock >= 5
                : stock === "Available"
                  ? p.stock > 0
                  : stock === "Low stock"
                    ? p.stock > 0 && p.stock < 5
                    : p.stock === 0)) &&
        [p.name, p.model, p.maker, p.article, p.location, p.full, p.category]
            .join(" ")
            .toLowerCase()
            .includes(q.trim().toLowerCase())
    );
}

export function sortCards(cards: Part[], field: string, descending: boolean) {
    const sorted = cards.slice();
    const collator = new Intl.Collator(undefined, { numeric: true });
    const key = (p: Part) => {
        switch (field) {
            case "name":
                return p.name;
            case "status":
                return p.status;
            case "active":
                return Number(p.active);
            case "stock":
                return p.stock;
            default:
                return p.id;
        }
    };
    sorted.sort((a, b) => {
        const x = key(a),
            y = key(b);
        const order =
            typeof x === "number" && typeof y === "number"
                ? x - y
                : collator.compare(String(x), String(y));
        return (descending ? -order : order) || b.id - a.id;
    });
    return sorted;
}

// Catalog snapshots are immutable. Drop the index along with its source snapshot.
const indexes = new WeakMap<Part[], ReadonlyMap<number, Part>>();
export function partIndex(parts: Part[]) {
    const existing = indexes.get(parts);
    if (existing) {
        return existing;
    }
    const index = new Map<number, Part>();
    for (const p of parts) {
        index.set(p.id, p);
    }
    indexes.set(parts, index);
    return index;
}
