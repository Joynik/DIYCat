// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import * as React from "react";

import { Backup } from "../../src/Backup";
import { Exchange } from "../../src/Exchange";
import type { Entry } from "../../src/ledger";
import { Libraries } from "../../src/Libraries";
import { LocalOptions } from "../../src/LocalOptions";
import { PreferencesPage } from "../../src/Preferences";
import { type Library, loadPreferences, type Preferences } from "../../src/storage";
import {
    board,
    cleanup,
    click,
    control,
    entry,
    field,
    fill,
    find,
    interact,
    line,
    mount,
} from "./workspace";

afterEach(async () => {
    await cleanup();
    clearMocks();
});
const t = (en: string) => en;
const noop = () => {};
const location = { uuid: "lab", path: "/synthetic/Lab" };
const second = { uuid: "other", path: "/synthetic/Parts" };
const policy = { startup: true, exit: false, daily: false, hour: 8, keep: 2 };
const state = { location, libraries: [second], policy, folder: "/synthetic/Archives" };
const base = { ...location, t, disabled: false, block: noop, switched: noop };

test("backup retention cannot drop below one and retains the launch schedule", async () => {
    const calls: unknown[] = [];
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        return calls.length === 1 ? state : { ...state, policy: { ...policy, keep: 1 } };
    });
    await mount(<Backup {...base} connected />);
    await click("Decrease");
    expect(calls[1]).toMatchObject([
        "maintenance",
        {
            action: "policy",
            expected: location,
            policy: { startup: true, exit: false, daily: false, hour: 8, keep: 1 },
        },
    ]);
    expect(control("Decrease").hasAttribute("disabled")).toBe(true);
    await click("Back up now");
    expect(calls[2]).toMatchObject(["maintenance", { action: "manual", expected: location }]);
});
test("cancelled restore leaves the current library open and unlocks controls", async () => {
    const switched: Library[] = [],
        locks: boolean[] = [];
    const props = {
        ...base,
        connected: true,
        switched: (lib: Library) => switched.push(lib),
        block: (v: boolean) => locks.push(v),
    };
    const calls: unknown[] = [];
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        return calls.length === 1 ? state : null;
    });
    await mount(<Backup {...props} />);
    await click("Restore ZIP");
    expect(calls[1]).toMatchObject(["maintenance", { action: "restore", expected: location }]);
    expect(locks).toEqual([true, false]);
    expect(switched).toHaveLength(0);
});
test("choosing the CLI library by name keeps the application on its original folder", async () => {
    const calls: unknown[] = [];
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        return calls.length === 1 ? state : { ...state, cliDefault: second };
    });
    await mount(<Libraries {...base} visible open={noop} />);
    const cli = find('[aria-label="CLI library"]');
    await click(cli);
    await click("Parts");
    expect(calls[1]).toMatchObject([
        "maintenance",
        { action: "default", expected: location, target: second },
    ]);
    expect(cli).toHaveProperty("value", "Parts");
    expect(find('[aria-label="Application library"]')).toHaveProperty("value", "Lab");
});
test("cancelling the file picker keeps CSV preview for a second save", async () => {
    const calls: unknown[] = [];
    const csv = "name\nBoard\n";
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        return cmd === "csv_exchange"
            ? { csv, token: "preview", rows: [{ name: "Board", values: {} }] }
            : calls.length === 3;
    });
    const props = {
        ...location,
        t,
        paths: new Map(),
        parts: [board],
        refresh: noop,
        editing: noop,
    };
    await mount(<Exchange {...props} />);
    await click("Preview export");
    expect(calls).toEqual([
        ["csv_exchange", { ...location, scope: "products", text: null, token: null }],
    ]);
    await click("Save CSV");
    expect(document.body.textContent).not.toContain("CSV saved");
    await click("Save CSV");
    expect(calls.slice(1)).toEqual([
        ["save_csv", { text: csv }],
        ["save_csv", { text: csv }],
    ]);
    expect(document.body.textContent).toContain("CSV saved");
});
async function settings(entries: Entry[] = []) {
    const patches: Partial<Preferences>[] = [],
        saved: Entry[] = [];
    const props: React.ComponentProps<typeof PreferencesPage> = {
        t,
        parts: [board],
        entries,
        save: (e) => {
            saved.push(e);
            return Promise.resolve(true);
        },
        editing: noop,
        prefs: await loadPreferences(),
        pref: (p) => patches.push(p),
        title: "Settings",
        libraryName: "Lab",
        path: location.path,
        connected: location.uuid,
        actions: null,
        locked: false,
        language: null,
        exchange: null,
        tab: "interface",
        selectTab: noop,
        block: noop,
        switched: noop,
    };
    function Settings() {
        const [tab, select] = React.useState<string | null>("interface");
        return <PreferencesPage {...props} tab={tab!} selectTab={select} />;
    }
    await mount(<Settings />);
    return { patches, saved };
}
test("switching back to NBU clears custom quotes and their sources", async () => {
    const { patches } = await settings();
    await click("USD");
    await click(find('[aria-label="Exchange rates"]'));
    await click("Custom rates");
    await fill(field("USD → UAH"), "41.2375");
    await click(find('[aria-label="Exchange rates"]'));
    await click("NBU");
    expect(patches).toMatchObject([
        { currency: "USD" },
        { usd: 412375 },
        { usd: 0, eur: 0, usdSource: "", eurSource: "" },
    ]);
});
test("theme, density and accent are independent settings", async () => {
    const { patches } = await settings();
    await click("Dark");
    await click("Compact");
    await click("#77aaff");
    expect(patches).toEqual([{ dark: true }, { dense: true }, { accent: "#77aaff" }]);
});
test("media cleanup sends only the reviewed orphan names after confirmation", async () => {
    const calls: unknown[] = [];
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        if (cmd === "maintenance") {
            return state;
        }
        return {
            referenced: 2,
            broken: [],
            unused: calls.length === 2 ? ["orphan.jpg"] : [],
            removed: calls.length === 2 ? 0 : 1,
        };
    });
    await mount(<Libraries {...base} visible open={noop} />);
    await click("Check");
    await click("Review unused photos");
    expect(find("[role=dialog]").textContent).toContain("orphan.jpg");
    await click("Cancel");
    expect(calls).toHaveLength(2);
    await click("Review unused photos");
    await click("Delete · 1");
    expect(calls.slice(1)).toEqual([
        ["inspect_media", { ...location, confirmed: null }],
        ["inspect_media", { ...location, confirmed: ["orphan.jpg"] }],
    ]);
    expect(document.body.textContent).toContain("Removed · 1");
});
test("receipt status previews the stock effect on existing purchases before save", async () => {
    const { saved } = await settings([
        entry("reference", 2, "purchases", { fields: ["ordered"] }),
        entry("purchase", 3, "Cart", { lines: [line] }),
    ]);
    await click("Statuses");
    await click(/^Purchases/);
    await click("Adds stock");
    expect(document.body.textContent).toContain("Board · 4 → 6");
    expect(saved).toHaveLength(0);
    await click("Save");
    expect(saved).toMatchObject([{ id: 2, name: "purchases", receipts: ["ordered"] }]);
});
test("duplicate reference entries block saving until corrected", async () => {
    const { saved } = await settings([entry("reference", 4, "stores", { fields: ["Shop"] })]);
    await click("Reference lists");
    await click(/^Stores/);
    await click("Add");
    await fill('[aria-label="Stores · 2"]', "Shop");
    expect(control("Save").hasAttribute("disabled")).toBe(true);
    await fill('[aria-label="Stores · 2"]', "Market");
    await click("Save");
    expect(saved).toMatchObject([{ id: 4, name: "stores", fields: ["Shop", "Market"] }]);
});

async function checkProvider(label: string, provider: string) {
    await click(label + provider);
    const select = field(label);
    expect(select.value).toBe(provider);
    expect(select.disabled).toBe(true);
}

test("browsing service providers outside the desktop shell cannot write connections", async () => {
    const calls: string[] = [];
    mockIPC((cmd) => calls.push(cmd));
    await settings();
    await click("API and services");
    await checkProvider("Database", "SQLite");
    await checkProvider("Images", "On disk");
    await checkProvider("Exchange rates", "Minfin · Web page");
    expect(calls).toEqual([]);
});
test("a late Minfin quote cannot override a switch back to NBU", async () => {
    const pending = Promise.withResolvers<number>();
    const original: unknown = Reflect.get(globalThis, "isTauri");
    Reflect.set(globalThis, "isTauri", true);
    try {
        mockIPC(() => pending.promise);
        const { patches } = await settings();
        await click(find('[aria-label="Exchange rates"]'));
        await click("Custom rates");
        await click("Minfin · USD");
        await click(find('[aria-label="Exchange rates"]'));
        await click("NBU");
        await interact(() => {
            pending.resolve(432100);
        });
        expect(patches).toEqual([{ usd: 0, eur: 0, usdSource: "", eurSource: "" }]);
    } finally {
        if (original === undefined) {
            Reflect.deleteProperty(globalThis, "isTauri");
        } else {
            Reflect.set(globalThis, "isTauri", original);
        }
    }
});
test("clearing a saved quote keeps the manual rate fields available for retyping", async () => {
    const defaults = await loadPreferences();
    function Rates() {
        const [prefs, patch] = React.useState({ ...defaults, usd: 410000 });
        const pref = React.useCallback(
            (p: Partial<Preferences>) => patch((old) => ({ ...old, ...p })),
            [],
        );
        return <LocalOptions prefs={prefs} pref={pref} t={t} />;
    }
    await mount(<Rates />);
    await fill(field("USD → UAH"), "");
    await fill(field("USD → UAH"), "42.5");
    expect(field("USD → UAH").value).toBe("42.5");
});

test("renaming a dashboard status updates its label without losing the project group", async () => {
    const { saved } = await settings([
        entry("reference", 2, "projects", {
            fields: ["planned", "in_progress"],
            labels: { planned: "Later" },
        }),
        entry("project", 3, "Radio", { status: "in_progress" }),
    ]);
    await click("Statuses");
    await click("Rename in linked records");
    await click(field("List"));
    await click(find('[role=option][value="projects"]'));
    await click(field("Current value"));
    await click("in_progress");
    await fill(field("Display name"), "Building");
    await click("Apply rename");
    expect(saved).toMatchObject([
        {
            fields: ["planned", "in_progress"],
            labels: { planned: "Later", in_progress: "Building" },
            fieldRenames: {},
        },
    ]);
});

test("shared article CSV requires an explicit import and cancellation leaves the catalog alone", async () => {
    const csv = "name,slug,category_slug,article\nProbe,p,lab,BC12";
    const calls: unknown[] = [];
    mockIPC((_, args) => {
        calls.push(args);
        return {
            csv: null,
            token: "reviewed",
            rows: [
                {
                    name: "Probe",
                    duplicateArticle: "BC12",
                    create: true,
                    values: { article: "BC12" },
                },
            ],
        };
    });
    const props = {
        ...location,
        t,
        paths: new Map(),
        parts: [board],
        refresh: noop,
        editing: noop,
    };
    await mount(<Exchange {...props} />);
    const choose = () =>
        interact(() => {
            const input = find('input[type="file"]');
            Object.defineProperty(input, "files", {
                value: [new File([csv], "catalog.csv")],
                configurable: true,
            });
            input.dispatchEvent(new Event("change", { bubbles: true }));
        });
    await choose();
    expect(document.body.textContent).toContain("Shared articles");
    expect(document.body.textContent).toContain("Probe (BC12)");
    await click("Cancel");
    expect(calls).toHaveLength(1);
    await choose();
    await click("Confirm shared articles and apply");
    expect(calls).toHaveLength(3);
    expect(calls[2]).toEqual({ ...location, text: csv, scope: "products", token: "reviewed" });
});
