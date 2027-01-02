// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import * as React from "react";

import { useSchedule } from "../../src/Backup";
import { CardHistory } from "../../src/CardHistory";
import { CreateLibrary } from "../../src/CreateLibrary";
import { Libraries } from "../../src/Libraries";
import { LibraryIdentity } from "../../src/libraryIdentity";
import { ProjectHistory } from "../../src/ProjectHistory";
import { type Library, loadPreferences } from "../../src/storage";
import { LibraryWindow } from "../../src/window/LibraryWindow";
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
    mount,
} from "./workspace";

afterEach(async () => {
    await cleanup();
    clearMocks();
});
const noop = () => {};
const t = (en: string) => en;
const identity = { uuid: "lab", path: "/synthetic/Lab" };

test("creation failure clears the folder but preserves a custom library name on retry", async () => {
    const creates: unknown[] = [],
        switched: Library[] = [],
        blocked: boolean[] = [];
    let closed = 0;
    mockIPC((cmd, args) => {
        if (cmd === "choose_library") {
            return creates.length ? "/synthetic/Other" : identity.path;
        }
        if (cmd === "create_library") {
            creates.push(args);
            if (creates.length === 1) {
                throw new Error("Folder unavailable");
            }
            return {
                ...identity,
                path: "/synthetic/Other",
                name: "Parts",
                revision: "1",
                parts: [],
                entries: [],
            };
        }
        throw new Error(cmd);
    });
    const props = {
        t,
        close: () => closed++,
        block: (v: boolean) => blocked.push(v),
        switched: (lib: Library) => switched.push(lib),
    };
    await mount(<CreateLibrary {...props} />);
    await click("Choose…");
    expect(field("Name").value).toBe("Lab");
    await fill(field("Name"), " Parts ");
    await click("Create");
    expect(control("Create").hasAttribute("disabled")).toBe(true);
    expect(field("Folder").value).toBe("");
    expect(switched).toHaveLength(0);
    expect(closed).toBe(0);
    await click("Choose…");
    await click("Create");
    expect(creates).toEqual([
        { name: "Parts", path: identity.path },
        { name: "Parts", path: "/synthetic/Other" },
    ]);
    expect(switched).toMatchObject([{ path: "/synthetic/Other", name: "Parts" }]);
    expect(blocked).toEqual([true, false, true, false]);
    expect(closed).toBe(1);
});
test("component history compares adjacent revisions across the page boundary", async () => {
    const calls: unknown[] = [];
    const rows = Array.from({ length: 22 }, (_, i) => ({
        ...board,
        revision: 22 - i,
        name: "Board " + (22 - i),
    }));
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        return calls.length === 2 ? rows.slice(20) : rows.slice(0, 21);
    });
    await mount(
        <LibraryIdentity.Provider value={identity}>
            <CardHistory part={rows[0]} t={t} />
        </LibraryIdentity.Provider>,
    );
    expect(find("del").textContent).toBe("Board 21");
    await click("Older versions");
    expect(document.body.textContent).toContain("#1 → #2");
    expect(find("del").textContent).toBe("Board 1");
    await click("Newer versions");
    expect(document.body.textContent).toContain("#21 → #22");
    expect(calls).toEqual(
        [22, 2, 22].map((through) => ["card_history", { ...identity, id: 11, through }]),
    );
});
test("reopening project history recovers after a read error", async () => {
    const calls: unknown[] = [];
    mockIPC((cmd, args) => {
        calls.push([cmd, args]);
        if (calls.length === 1) {
            throw new Error("Offline");
        }
        return [{ revision: 2, at: 1700000000, changes: [["part", 2, 5, "Board", 11]] }];
    });
    const props = { t, project: entry("project", 7, "Robot"), entries: [] };
    await mount(
        <LibraryIdentity.Provider value={identity}>
            <ProjectHistory {...props} />
        </LibraryIdentity.Provider>,
    );
    await click("Project history");
    expect(find("[role=alert]").textContent).toContain("Offline");
    await click("Close");
    await click("Project history");
    expect(find("[role=dialog]").textContent).toContain("Board");
    expect(find("[role=dialog]").textContent).toContain("2 → 5");
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(calls).toEqual(
        Array.from({ length: 2 }, () => ["project_history", { ...identity, id: 7 }]),
    );
});

test("creation waits for the restored library backup, then submits the selected folder exactly once", async () => {
    const archive = Promise.withResolvers<void>();
    const writes: unknown[] = [];
    const opened: Library[] = [];
    const errors: string[] = [];
    const fail = (message: string) => errors.push(message);
    const path = "/synthetic/New";
    mockIPC((cmd, args) => {
        if (cmd === "maintenance" && args && "action" in args) {
            if (args.action === "startup") {
                return archive.promise;
            }
            if (args.action === "read") {
                return { location: identity, libraries: [] };
            }
        }
        if (cmd === "choose_library") {
            return path;
        }
        if (cmd === "create_library") {
            writes.push(args);
            return { uuid: "new", path, name: "Workshop", revision: "1", parts: [], entries: [] };
        }
        throw new Error(cmd);
    });
    const props = {
        ...identity,
        t,
        visible: true,
        open: () => {},
        switched: (lib: Library) => opened.push(lib),
    };
    function RestoredLibrary() {
        const [busy, block] = React.useState(false);
        const scheduledBackup = useSchedule(identity.uuid, identity.path, fail, busy);
        return (
            <Libraries {...props} disabled={busy} block={block} scheduledBackup={scheduledBackup} />
        );
    }
    await mount(<RestoredLibrary />);
    await click("Create library");
    await click("Choose…");
    await fill(field("Name"), " Workshop ");
    await click("Create");
    expect(writes).toHaveLength(0);
    expect(find("output").textContent).toContain("backup");
    expect(field("Folder").value).toBe(path);
    expect(field("Name").value).toBe(" Workshop ");
    expect(control("Create").hasAttribute("disabled")).toBe(true);
    await interact(() => {
        archive.resolve();
    });
    expect(writes).toEqual([{ path, name: "Workshop" }]);
    expect(opened).toMatchObject([{ uuid: "new", path, name: "Workshop" }]);
    expect(errors).toEqual([]);
    expect(document.querySelector("[role=dialog]")).toBeNull();
});

const current: Library = {
    ...identity,
    parts: [board],
    entries: [entry("category", 1, "Lab")],
    revision: "v1",
};
test("the window submits one write and retains a failed draft for retry with the new revision", async () => {
    const pending = Promise.withResolvers<never>();
    const writes: unknown[] = [];
    mockIPC((cmd, args) => {
        if (cmd !== "save_component") {
            return null;
        }
        writes.push(args);
        if (writes.length === 1) {
            return pending.promise;
        }
        return {
            saved: {
                ...board,
                revision: writes.length,
                name: writes.length === 2 ? "Probe" : "Bench",
            },
            revision: "v" + writes.length,
        };
    });
    await mount(
        <LibraryWindow
            library={current}
            problem=""
            prefs={await loadPreferences()}
            setPrefs={noop}
        />,
    );
    await click("Edit component");
    await fill(field("Name"), "Probe");
    const button = control("Save changes");
    await interact(() => {
        button.click();
        button.click();
    });
    expect(writes).toHaveLength(1);
    await interact(() => pending.reject("stale"));
    expect(find('[role="alert"]')).toBeDefined();
    await click("Close dialog");
    expect(field("Name").value).toBe("Probe");
    await click("Save and continue");
    await fill(field("Name"), "Bench");
    await click("Save changes");
    expect(writes).toMatchObject([
        { ...identity, revision: "v1", part: { name: "Probe" } },
        { ...identity, revision: "v1", part: { name: "Probe" } },
        { ...identity, revision: "v2", part: { name: "Bench", revision: 2 } },
    ]);
    expect(find("main.browse").textContent).toContain("Bench");
});
