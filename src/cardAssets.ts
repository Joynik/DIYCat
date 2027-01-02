export type Crop = { left: number; right: number; top: number; bottom: number };
export type Attachment = { name: string; size: number; key: string };
export type CardAssets = { crops?: (Crop | null)[]; documents?: Attachment[] };
export type GalleryChange = { photos: string[]; crops: (Crop | null)[] };
export const fullFrame: Crop = { left: 0, top: 0, right: 100, bottom: 100 };
export function frame(value: Crop) {
    return value.left === 0 && value.top === 0 && value.bottom === 100 && value.right === 100
        ? null
        : value;
}
export function reorderFrames(
    photos: string[],
    crops: CardAssets["crops"],
    next: string[],
): GalleryChange {
    if (!crops?.length) {
        return { photos: next, crops: [] };
    }
    const map = new Map(photos.map((key, i) => [key, crops[i]]));
    return { photos: next, crops: next.map((key) => map.get(key) ?? null) };
}
export const formats = ".pdf,.txt,.kicad_sch,.kicad_pcb";
export function validFiles(files: Pick<Attachment, "name" | "size">[]) {
    return (
        files.length <= 16 &&
        new Set(files.map((f) => f.name.toLowerCase())).size === files.length &&
        files.every(
            (f) =>
                f.size > 0 &&
                f.name === f.name.trim() &&
                !f.name.startsWith(".") &&
                new TextEncoder().encode(f.name).length <= 240 &&
                !/[/\\:]/.test(f.name) &&
                formats.split(",").some((ext) => f.name.toLowerCase().endsWith(ext)),
        ) &&
        files.reduce((sum, f) => sum + f.size, 0) <= 16 * 1024 * 1024
    );
}
export function dataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        const fail = () => reject(new Error("Read failed"));
        reader.addEventListener("load", () =>
            typeof reader.result === "string" ? resolve(reader.result) : fail(),
        );
        reader.addEventListener("error", fail);
        reader.addEventListener("abort", fail);
        reader.readAsDataURL(file);
    });
}
