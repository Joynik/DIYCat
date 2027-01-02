import { invoke, isTauri } from "@tauri-apps/api/core";

import type { Part } from "./catalog";
import type { Entry } from "./ledger";

export const desktop = isTauri();
const defaults = {
    lang: "en",
    dark: false,
    accent: "#ffad0a",
    compact: false,
    dense: false,
    pinned: {} as Record<string, number[]>,
    grid: false,
    folded: {} as Record<string, number[]>,
    hide: false,
    currency: "UAH",
    usd: 0,
    eur: 0,
    usdSource: "",
    eurSource: "",
};
export type Preferences = typeof defaults;
export type Library = {
    name?: string;
    warning?: string;
    revision: string;
    uuid: string;
    path: string;
    entries: Entry[];
    parts: Part[];
};

let pending = Promise.resolve();
export function writePreferences(prefs: Partial<Preferences>) {
    if (!desktop) {
        return Promise.resolve();
    }
    const next = pending.then(() => invoke<void>("save_preferences", { prefs }));
    pending = next.catch(() => undefined);
    return next;
}

export async function loadPreferences() {
    if (!desktop) {
        return defaults;
    }
    const stored = await invoke<Preferences | null>("load_preferences");
    if (stored) {
        return { ...defaults, ...stored };
    }
    await writePreferences({});
    return defaults;
}

export function openLibrary() {
    return invoke<Library | null>("load_library");
}

export function writePart(uuid: string, path: string, revision: string, part: Part) {
    return invoke<{ saved: Part; revision: string }>("save_component", {
        uuid,
        path,
        revision,
        part,
    });
}

export function writeEntry(uuid: string, path: string, revision: string, entry: Entry) {
    return invoke<{ saved: Entry; library: Library }>("save_entry", {
        uuid,
        path,
        revision,
        entry,
    });
}
