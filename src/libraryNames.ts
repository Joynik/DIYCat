import type { LibraryState } from "./Backup";

export function folderName(path: string) {
    return path.replace(/\/+$/u, "").split("/").at(-1) || "DIYCat";
}

export function libraryOptions(state: LibraryState | null) {
    if (!state) {
        return [];
    }
    const locations = [...(state.location ? [state.location] : []), ...(state.libraries ?? [])];
    const used = new Set<string>();
    const labels = new Map<string, string>();
    // Active and recent folders change order after a switch. Number collisions in path order.
    const ordered = locations.slice();
    ordered.sort((a, b) => a.path.localeCompare(b.path));
    for (const { path } of ordered) {
        const name = state.names?.[path] || folderName(path);
        let label = name;
        let index = 2;
        while (used.has(label)) {
            label = name + " (" + index++ + ")";
        }
        used.add(label);
        labels.set(path, label);
    }
    return locations.map((location) => ({
        value: location.path,
        label: labels.get(location.path) ?? folderName(location.path),
        location,
    }));
}
