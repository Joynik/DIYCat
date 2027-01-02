import { MantineProvider } from "@mantine/core";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { blank, type Part } from "../../src/catalog";
import { categoryPaths, emptyEntry, emptyLine, type Entry, type Kind } from "../../src/ledger";
import { LibraryIdentity } from "../../src/libraryIdentity";
import { loadPreferences } from "../../src/storage";
import { theme } from "../../src/ui";
import { Workspace, type WorkspaceProps } from "../../src/Workspace";

const appearance = theme("#ffad0a", "en");
const noop = () => {};
const identity = { uuid: "test", path: "/synthetic" };
let root: ReturnType<typeof createRoot> | undefined;
// Use async act even for synchronous DOM actions so React flushes pending updates.
export function interact(action: () => void) {
    return React.act(() => Promise.resolve(action()));
}
export async function mount(node: React.ReactNode) {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await render(node);
}
function render(node: React.ReactNode) {
    return interact(() =>
        root!.render(
            <MantineProvider env="test" theme={appearance}>
                {node}
            </MantineProvider>,
        ),
    );
}
export async function cleanup() {
    await interact(() => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
}
export function entry(kind: Kind, id: number, name: string, fields: Partial<Entry> = {}): Entry {
    return { ...emptyEntry(kind), id, name, date: "2026-04-04", revision: 1, ...fields };
}
export const line = { ...emptyLine, component: 11, quantity: 2, amount: 100, lineId: "l1" };
export const board = {
    ...blank,
    id: 11,
    revision: 1,
    name: "Board",
    article: "BC12",
    stock: 4,
    category: "Lab",
    location: "A-01",
};
export async function open(page: number, entries: Entry[], options: Partial<WorkspaceProps> = {}) {
    const saved: Entry[] = [],
        removed: (Entry | Part)[] = [],
        focused: number[] = [];

    const props: WorkspaceProps = {
        page,
        entries,
        parts: [board, { ...board, id: 12, name: "LED", article: "LT3", stock: 0 }],
        uuid: "test",
        paths: categoryPaths(entries),
        prefs: await loadPreferences(),
        labels: [
            "Overview",
            "Components",
            "Categories",
            "Projects",
            "Purchases",
            "Expenses",
            "Notes",
        ],
        demoMode: false,
        t: (en) => en,
        editing: noop,
        pref: noop,
        openCsv: noop,
        moveCategory: noop,
        reorderNotes: noop,
        saveNotes: () => Promise.resolve(true),
        save: (e) => {
            saved.push(e);
            return Promise.resolve(e);
        },
        askRemoval: (e) => removed.push(e),
        focusPart: (id) => focused.push(id),
        navigate: noop,
        ...options,
    };

    const view = (rows: Entry[]) => (
        <LibraryIdentity.Provider value={props.uuid ? identity : null}>
            <Workspace {...props} entries={rows} paths={categoryPaths(rows)} />
        </LibraryIdentity.Provider>
    );
    await mount(view(entries));
    return { saved, removed, focused, reload: (rows: Entry[]) => render(view(rows)) };
}
export function find(selector: string) {
    const node = document.querySelector<HTMLElement>(selector);
    if (!node) {
        throw new Error("Missing " + selector);
    }
    return node;
}
export function control(name: string | RegExp) {
    const nodes = [
        ...document.querySelectorAll<HTMLElement>(
            "button,summary,[role=menuitem],[role=option],label,a",
        ),
    ];
    const match = nodes.find(
        (n) =>
            !n.closest('[hidden], [data-hidden], [style*="display: none"]') &&
            [n.getAttribute("aria-label"), n.title, n.textContent.trim()].some(
                (s) => s && (typeof name === "string" ? s === name : name.test(s)),
            ),
    );
    if (!match) {
        throw new Error(
            "Missing " +
                name +
                " among " +
                nodes.map((n) => n.getAttribute("aria-label") || n.textContent.trim()).join("|"),
        );
    }
    return match;
}
export async function click(name: string | RegExp | HTMLElement) {
    const el = name instanceof HTMLElement ? name : control(name);
    await interact(() => el.click());
}
export async function fill(selector: string | HTMLElement, value: string) {
    const input = typeof selector === "string" ? find(selector) : selector;
    const prototype =
        input instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
    await interact(() => {
        Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
export function field(label: string) {
    const el = [...document.querySelectorAll("label")].find(
        (l) => l.textContent.replace(/\s*\*$/, "").trim() === label,
    )?.control;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        throw new Error("Missing field " + label);
    }
    return el;
}
