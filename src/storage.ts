import { invoke, isTauri } from "@tauri-apps/api/core";

import type { Part } from "./catalog";
import type { Entry } from "./ledger";

export const desktop = isTauri();
export const defaults = {
    lang: "en",
    dark: false,
    accent: "#ffad0a",
    compact: false,
    grid: false,
    hide: false,
    currency: "UAH",
    usd: 0,
    eur: 0,
    first: "",
    last: "",
    email: "",
    avatar: "",
};
export type Preferences = typeof defaults;
export type Library = { uuid: string; path: string; entries: Entry[]; parts: Part[] };

let pending = Promise.resolve();
export function writePreferences(prefs: Preferences) {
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
    await writePreferences(defaults);
    return defaults;
}

export function openLibrary(create?: boolean) {
    return create === undefined
        ? invoke<Library | null>("load_library")
        : invoke<Library | null>("choose_library", { create });
}

export function writePart(uuid: string, part: Part) {
    return invoke<Part>("save_component", { uuid, part });
}

export function writeEntry(uuid: string, entry: Entry) {
    return invoke<Entry>("save_entry", { uuid, entry });
}
