import { Button, Group, Stack, Text } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import { CardDialog } from "./CardDialog";
import type { Entry } from "./ledger";
import { LibraryIdentity } from "./libraryIdentity";
import { stageName } from "./Stage";
import type { Translate } from "./ui";

type Change =
    | ["part", number, number, string, number]
    | ["status" | "group" | "name" | "date", string, string]
    | ["inactive", boolean, boolean]
    | ["notes" | "files"];
type Revision = { revision: number; at: number; changes: Change[] };

export function ProjectHistory({
    project,
    entries,
    t,
}: {
    project: Entry;
    entries: Entry[];
    t: Translate;
}) {
    const library = React.useContext(LibraryIdentity);
    const [opened, show] = React.useState(false);
    const [rows, set] = React.useState<Revision[]>();
    const [error, fail] = React.useState("");
    const open = React.useCallback(() => show(true), []);
    const close = React.useCallback(() => show(false), []);
    React.useEffect(() => {
        if (!opened) {
            return undefined;
        }
        let active = true;
        void invoke<Revision[]>("project_history", { ...library, id: project.id })
            .then((data) => {
                if (active) {
                    fail("");
                    set(data);
                }
                return data;
            })
            .catch((e: unknown) => {
                if (active) {
                    fail(String(e));
                }
            });
        return () => {
            active = false;
        };
    }, [library, opened, project.id]);
    const labels = {
        name: t("Name", "Название", "Назва"),
        status: t("Status", "Статус", "Статус"),
        group: t("Group", "Группа", "Група"),
        date: t("Date", "Дата", "Дата"),
        inactive: t("Archived", "В архиве", "В архіві"),
        notes: t("Notes changed", "Описание изменено", "Опис змінено"),
        files: t("Files changed", "Файлы изменены", "Файли змінено"),
    };
    const render = (key: Change[0], v: string | number | boolean) =>
        key === "status"
            ? stageName(entries, "projects", String(v), t)
            : typeof v === "boolean"
              ? v
                  ? t("Yes", "Да", "Так")
                  : t("No", "Нет", "Ні")
              : String(v) || "—";
    const title = t("Project history", "История проекта", "Історія проєкту");
    return (
        <>
            <Button variant="default" onClick={open}>
                {title}
            </Button>
            {opened && (
                <CardDialog opened centered onClose={close} title={title} size={520}>
                    <Stack>
                        <b>{project.name}</b>
                        {error ? (
                            <p role="alert">{error}</p>
                        ) : !rows ? (
                            "…"
                        ) : !rows.length ? (
                            t("No changes yet", "Изменений пока нет", "Змін поки немає")
                        ) : (
                            rows.map((row) => (
                                <Stack gap="xs" key={row.revision}>
                                    <Text size="sm" c="dimmed">
                                        {new Date(row.at * 1000).toLocaleString(
                                            t("en-US", "ru-RU", "uk-UA"),
                                        )}
                                    </Text>
                                    {row.changes.map(([key, a, b, name, id]) => (
                                        <Group
                                            className="linkPanel"
                                            justify="space-between"
                                            key={key + "-" + (id ?? "")}
                                        >
                                            <b>{key === "part" ? name : labels[key]}</b>
                                            {a !== undefined && b !== undefined && (
                                                <span>
                                                    {render(key, a)} → {render(key, b)}
                                                </span>
                                            )}
                                        </Group>
                                    ))}
                                </Stack>
                            ))
                        )}
                        <Group justify="end">
                            <Button variant="default" onClick={close}>
                                {t("Close", "Закрыть", "Закрити")}
                            </Button>
                        </Group>
                    </Stack>
                </CardDialog>
            )}
        </>
    );
}
