import { expect, test } from "bun:test";

import { MantineProvider } from "@mantine/core";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Notes } from "../src/Notes";
import { loadPreferences } from "../src/storage";
import { Workspace, type WorkspaceProps } from "../src/Workspace";

const noop = () => {};

test("an empty notebook offers the first note without a selected record", async () => {
    const props: React.ComponentProps<typeof Notes> = {
        scope: "test",
        prefs: await loadPreferences(),
        pref: noop,
        rows: [],
        t: (en) => en,
        editing: noop,
        saveNotes: () => Promise.resolve(true),
        reorderNotes: noop,
        askRemoval: noop,
    };
    const html = renderToStaticMarkup(
        <MantineProvider env="test">
            <Notes {...props} />
        </MantineProvider>,
    );
    expect(html).toContain("Write your first note");
    expect(html).toContain("New note");
});

test("a fresh overview offers a starting point instead of empty totals", async () => {
    const props: WorkspaceProps = {
        uuid: "test",
        openCsv: noop,
        focusPart: noop,
        paths: new Map(),
        prefs: await loadPreferences(),
        pref: noop,
        moveCategory: noop,
        saveNotes: () => Promise.resolve(true),
        reorderNotes: noop,
        askRemoval: noop,
        demoMode: false,
        t: (en) => en,
        parts: [],
        entries: [],
        page: 0,
        labels: ["Overview"],
        save: (entry) => Promise.resolve(entry),
        navigate: noop,
        editing: noop,
    };
    const html = renderToStaticMarkup(
        <MantineProvider env="test">
            <Workspace {...props} />
        </MantineProvider>,
    );
    expect(html).toContain("Go to categories");
});
