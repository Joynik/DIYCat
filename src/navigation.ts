import { Boxes, Folder, House, Microchip, Notebook, Receipt, ShoppingCart } from "lucide-react";

export const pageIcons = [
    House,
    Microchip,
    Boxes,
    Folder,
    ShoppingCart,
    Receipt,
    Notebook,
] as const;

// A visit outside the catalog and journals clears the journal.
export function visit(current: { page: number; journal: number | null }, page: number | "reset") {
    if (page === "reset") {
        return { page: 1, journal: null };
    }
    if (current.page === page) {
        return current;
    }
    const journal = page === 1 ? current.journal : page === 3 || page === 4 ? page : null;
    return { page, journal };
}

type Layout = { page: number; journal: number | null; settings: string | null };

// Only one companion view can share the catalog. Leaving settings drops transient panels.
export function layout(current: Layout, target: number | "reset" | { tab: string }): Layout {
    if (typeof target === "object") {
        return { page: 9, journal: null, settings: target.tab };
    }
    const route = visit(current, target);
    const retain = target === 9 || (target === 1 && current.settings !== null);
    return { ...route, settings: retain ? "interface" : null };
}
