import { generateSlug } from "./slug";
import { TextInput } from "@mantine/core";
import { Pencil, RefreshCw } from "lucide-react";
import * as React from "react";

import { Tool, type Translate } from "./ui";

type Identified = { id: number; slug: string; name: string };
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
    const [mode, setMode] = React.useState(() => (row.id < 0 && !row.slug ? "auto" : "locked"));
    const used = React.useMemo(
        () => new Set(records.filter((r) => r.id !== row.id).map((r) => r.slug)),
        [records, row.id],
    );
    const auto = row.name.trim() ? generateSlug(row.name, used) : "";
    React.useLayoutEffect(() => {
        if (mode === "auto" && row.slug !== auto) change(auto);
    }, [auto, change, mode, row.slug]);
    const manual = mode === "manual";
    return (
        <TextInput
            label={t("Slug", "Слаг", "Слаг")}
            placeholder={t("Automatic ID", "Автоматический ID", "Автоматичний ID")}
            maxLength={180}
            pattern="[a-zA-Z0-9_\-]*"
            value={row.slug ?? ""}
            readOnly={!manual}
            className="slug"
            onChange={(e) => change(e.currentTarget.value)}
            rightSection={
                <Tool
                    icon={manual ? RefreshCw : Pencil}
                    label={
                        manual
                            ? t("Generate slug", "Создать слаг", "Створити слаг")
                            : t("Edit slug", "Изменить слаг", "Змінити слаг")
                    }
                    click={() => setMode(manual ? "auto" : "manual")}
                />
            }
        />
    );
}
