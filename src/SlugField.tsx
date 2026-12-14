import { Group, TextInput } from "@mantine/core";
import { RefreshCw } from "lucide-react";
import * as React from "react";

import { Tool, type Translate } from "./ui";

type Identified = { id: number; slug: string; name: string };
export function generateSlug(name: string, used: string[]) {
    const base =
        name
            .normalize("NFKD")
            .toLowerCase()
            .replaceAll(/[^a-z0-9]+/g, "-")
            .slice(0, 165)
            .replaceAll(/^-|-$/g, "") || "item";
    const taken = new Set(used);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) {
        slug = base + "-" + n;
    }
    return slug;
}
export function SlugField({
    row,
    records,
    change,
    t,
}: {
    row: Identified;
    records: Identified[];
    change: (value: string) => void;
    t: Translate;
}) {
    const input = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => change(e.currentTarget.value),
        [change],
    );
    const generate = React.useCallback(
        () =>
            change(
                generateSlug(
                    row.name,
                    records.filter((r) => r.id !== row.id).map((r) => r.slug),
                ),
            ),
        [row, records, change],
    );
    return (
        <Group align="end" wrap="nowrap">
            <TextInput
                flex={1}
                label={t("Slug", "Слаг", "Слаг")}
                placeholder={t("Automatic ID", "Автоматический ID", "Автоматичний ID")}
                maxLength={180}
                pattern="[a-zA-Z0-9_\-]*"
                value={row.slug ?? ""}
                onChange={input}
            />
            <Tool
                icon={RefreshCw}
                label={t("Generate slug", "Создать slug", "Створити slug")}
                click={generate}
            />
        </Group>
    );
}
