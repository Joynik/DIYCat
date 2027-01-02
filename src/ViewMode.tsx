import { SegmentedControl } from "@mantine/core";
import { ChartColumn, PanelRight, Table2 } from "lucide-react";
import * as React from "react";

import type { Translate } from "./ui";

export function ViewMode({
    mode,
    change,
    t,
    compare = false,
    project = false,
}: {
    mode: string;
    change: (mode: string) => void;
    t: Translate;
    compare?: boolean;
    project?: boolean;
}) {
    const options = React.useMemo(
        () =>
            [
                {
                    value: "list",
                    label: project
                        ? t("Table", "Таблица", "Таблиця")
                        : t("Journal", "Журнал", "Журнал"),
                },
                { value: "split", label: t("Split view", "С просмотром", "З переглядом") },
                ...(compare
                    ? [
                          {
                              value: "price",
                              label: t("Compare prices", "Сравнение цен", "Порівняння цін"),
                          },
                      ]
                    : []),
            ].map(({ value, label }) => ({
                value,
                label: (
                    <span className="viewLabel">
                        {value === "list" ? (
                            <Table2 size={16} />
                        ) : value === "split" ? (
                            <PanelRight size={16} />
                        ) : (
                            <ChartColumn size={16} />
                        )}
                        {label}
                    </span>
                ),
            })),
        [t, project, compare],
    );
    return <SegmentedControl value={mode} onChange={change} data={options} />;
}
