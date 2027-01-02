// @vitest-environment happy-dom
import { expect, spyOn, test } from "bun:test";

import * as React from "react";
import * as client from "react-dom/client";

import { click, control, field, fill, find, interact } from "./workspace";

// Capture the real root solely to unmount the entry module and its portals.
test("application startup, draft protection and cross-page changes in a demo session", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    host.id = "root";
    const language = document.documentElement.lang;
    const create = spyOn(client, "createRoot");
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    try {
        await React.act(async () => {
            await import("../../src/main");
        });
        expect(create).toHaveBeenCalledTimes(1);
        expect(find("nav [aria-current]").getAttribute("aria-label")).toBe("Components");
        await click("Collapse");
        await click("Expand");
        await click("Edit component");
        await fill(field("Name"), "Bench controller");
        await click("Notes");
        await click("Keep editing");
        expect(field("Name").value).toBe("Bench controller");
        await click("Save changes");
        expect(document.body.textContent).toContain("Bench controller");
        await click("Notes");
        await click("New note");
        await fill(field("Name"), "Calibration");
        await fill(field("Note text"), "Scope A");
        await click("Save");
        await click("Components");
        await click("Edit component");
        await fill(field("Name"), "Not saved");
        await click("Notes");
        await click("Discard draft");
        expect(find("nav [aria-current]").getAttribute("aria-label")).toBe("Notes");
        expect(document.body.textContent).toContain("Scope A");
        await click("Components");
        expect(document.body.textContent).not.toContain("Not saved");
        expect(document.body.textContent).toContain("Bench controller");
        await click("Delete · Bench controller");
        await click("Delete");
        expect(find("main.browse").textContent).not.toContain("Bench controller");
        await click("Settings");
        await click("Dark");
        expect(control("Dark").getAttribute("aria-pressed")).toBe("true");
        await click("Overview");
        await click("Settings");
        expect(control("Dark").getAttribute("aria-pressed")).toBe("true");
        await checkCategoryPersistence();
    } finally {
        const result = create.mock.results[0];
        create.mockRestore();
        if (result?.type === "return") {
            await interact(() => result.value.unmount());
        }
        host.remove();
        document.documentElement.lang = language;
        Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    }
});

async function checkCategoryPersistence() {
    await click("Categories");
    await click("Create category");
    await fill(field("Name"), "Lab instruments");
    await click("Save");
    await click("Edit · Lab instruments");
    await fill(field("Name"), "Meters");
    await click("Save");
    await click("Components");
    await click("Add component");
    await click(field("Category"));
    const category = field("Category");
    await fill(category, "Meters");
    async function press(key: string) {
        await interact(() => {
            category.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        });
    }
    await press("ArrowDown");
    await press("Enter");
    await fill(field("Name"), "DC probe");
    await click("Create component");
    expect(find("main.browse").textContent).toContain("DC probe");
    await click("Categories");
    await click("Delete · Meters");
    expect(find("[role=dialog]").textContent).toContain("Cannot delete");
    expect(find("[role=dialog]").textContent).toContain("DC probe");
}
