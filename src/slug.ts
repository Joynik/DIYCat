const letters: Record<string, string> = {
    а: "a",
    б: "b",
    в: "v",
    г: "g",
    ґ: "g",
    д: "d",
    е: "e",
    ё: "yo",
    є: "ye",
    ж: "zh",
    з: "z",
    и: "i",
    і: "i",
    ї: "yi",
    й: "y",
    к: "k",
    л: "l",
    м: "m",
    н: "n",
    о: "o",
    п: "p",
    р: "r",
    с: "s",
    т: "t",
    у: "u",
    ф: "f",
    х: "kh",
    ц: "ts",
    ч: "ch",
    ш: "sh",
    щ: "shch",
    ъ: "",
    ы: "y",
    ь: "",
    э: "e",
    ю: "yu",
    я: "ya",
};
export function generateSlug(name: string, used: ReadonlySet<string> | string[]) {
    const base =
        name
            .normalize("NFC")
            .toLowerCase()
            .replace(/[а-яёіїєґ]/g, (c) => letters[c])
            .normalize("NFKD")
            .replace(/[’'ʼ]|\p{M}/gu, "")
            .replaceAll(/[^a-z0-9]+/g, "-")
            .slice(0, 165)
            .replaceAll(/^-|-$/g, "") || "item";
    const taken = Array.isArray(used) ? new Set(used) : used;
    let slug = base;
    for (let n = 2; taken.has(slug); n++) {
        slug = base + "-" + n;
    }
    return slug;
}
