import { Group, Pagination, Select } from "@mantine/core";
import * as React from "react";

import type { Translate } from "./ui";
const sizes = ["20", "25", "50", "100"];
export function Pager({
    page,
    count,
    size,
    go,
    resize,
    t,
}: {
    page: number;
    count: number;
    size: number;
    go: (page: number) => void;
    resize: (size: number) => void;
    t: Translate;
}) {
    const change = React.useCallback(
        (value: string | null) => {
            if (value && sizes.includes(value)) {
                resize(Number(value));
            }
        },
        [resize],
    );
    if (count <= 20) {
        return null;
    }
    const total = Math.ceil(count / size);
    return (
        <Group justify="space-between" my="md">
            {total > 1 && <Pagination total={total} value={page} onChange={go} siblings={0} />}
            <Select
                aria-label={t("Rows per page", "Строк на странице", "Рядків на сторінці")}
                w={90}
                data={sizes}
                allowDeselect={false}
                value={String(size)}
                onChange={change}
            />
        </Group>
    );
}
