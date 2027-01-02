// @vitest-environment happy-dom
import { afterEach, expect, test } from "bun:test";

import { cleanup, click, entry, field, fill, find, line, open } from "./workspace";

afterEach(cleanup);

test("project order contains only the deficit", async () => {
    const { saved } = await open(3, [
        entry("project", 7, "Robot", { lines: [{ ...line, quantity: 6 }] }),
    ]);
    await click("Split view");
    await click("Create order");
    await fill(field("Store"), "Parts");
    await click("Save");
    expect(saved).toMatchObject([
        { kind: "purchase", group: "Parts", lines: [{ component: 11, quantity: 2 }] },
    ]);
});

test("project summary routes deletion to the selected project", async () => {
    const robot = entry("project", 7, "Robot", { lines: [line] });
    const { removed } = await open(3, [robot, entry("project", 9, "Bench")]);
    await click("View details · Robot");
    expect(find("[role=dialog]").textContent).toContain("Robot");
    await click("Delete project");
    expect(removed).toEqual([robot]);
});

test("write-off prepared from a project excludes purchase pricing", async () => {
    const { saved } = await open(3, [entry("project", 7, "Robot", { lines: [line] })]);
    await click("Split view");
    await click("Write off parts");
    await click("Save");
    expect(saved).toMatchObject([
        { kind: "expense", project: 7, lines: [{ component: 11, quantity: 2, amount: 0 }] },
    ]);
});

test("a new project can be assembled by searching for a component by article", async () => {
    const { saved } = await open(3, [entry("project", 7, "Bench")]);
    await click("Create project");
    await fill(field("Name"), "Panel");
    await click("Add component");
    await fill('[aria-label="Add component"]', "LT3");
    await click(/LED/);
    await click("Save");
    expect(saved).toMatchObject([
        { kind: "project", name: "Panel", lines: [{ component: 12, quantity: 1 }] },
    ]);
});

test("project cover reordering moves its crop and cancelled removal keeps the photo", async () => {
    const crop = { top: 10, left: 10, bottom: 90, right: 90 };
    const photos = ["data:image/svg+xml,<svg/>", "data:image/svg+xml,<svg width='2'/>"];
    const { saved } = await open(3, [
        entry("project", 7, "Robot", { photos, crops: [null, crop] }),
    ]);
    await click("Edit · Robot");
    await click("Photos and documents");
    await click("Make cover 2");
    await click("Remove photo 1");
    await click(find("[role=dialog] button[data-autofocus]"));
    await click("Save");
    expect(saved).toMatchObject([{ photos: [photos[1], photos[0]], crops: [crop, null] }]);
});

test("reset crop saves the original photo without a stale frame", async () => {
    const photos = ["data:image/svg+xml,<svg/>"];
    const { saved } = await open(3, [
        entry("project", 7, "Robot", {
            photos,
            crops: [{ top: 10, left: 10, bottom: 90, right: 90 }],
        }),
    ]);
    await click("Edit · Robot");
    await click("Photos and documents");
    await click("Crop photo 1");
    await click("Reset crop");
    await click("Apply");
    await click("Save");
    expect(saved).toMatchObject([{ photos, crops: [] }]);
});

test("project detachment removes only the confirmed document", async () => {
    const doc = { name: "board.pdf", size: 64, key: "board" };
    const { saved } = await open(3, [
        entry("project", 7, "Robot", {
            documents: [doc, { name: "parts.txt", size: 8, key: "parts" }],
        }),
    ]);
    await click("Edit · Robot");
    await click("Photos and documents");
    await click("Detach · parts.txt");
    await click("Detach");
    await click("Save");
    expect(saved[0]?.documents).toEqual([doc]);
});
