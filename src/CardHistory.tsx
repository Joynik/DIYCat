import { Group, Select, Stack, Text } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, ArrowRight } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { Documents } from "./Documents";
import { errorMessage } from "./errors";
import { changes } from "./history";
import { LibraryIdentity } from "./libraryIdentity";
import { Photos } from "./Photos";
import { Tool, type Translate } from "./ui";

const pageSize = 20;
export function CardHistory({ part, t }: { part: Part; t: Translate }) {
    const library = React.useContext(LibraryIdentity);
    const [through, page] = React.useState(part.revision);
    const [rows, set] = React.useState<Part[]>([]);
    const [index, choose] = React.useState(0);
    const [error, fail] = React.useState("");
    React.useEffect(() => {
        let live = true;
        void invoke<Part[]>("card_history", { ...library, id: part.id, through })
            .then((data) => {
                if (live) {
                    set(data);
                }
                return data;
            })
            .catch((e: unknown) => {
                if (live) {
                    fail(String(e));
                }
            });
        return () => {
            live = false;
        };
    }, [library, through, part.id]);
    const select = React.useCallback((value: string | null) => choose(Number(value)), []);
    const flip = React.useCallback((revision: number) => {
        set([]);
        choose(0);
        fail("");
        page(revision);
    }, []);
    const older = React.useCallback(() => flip(rows[pageSize].revision), [flip, rows]);
    const newer = React.useCallback(
        () => flip(Math.min(part.revision, through + pageSize)),
        [flip, part.revision, through],
    );
    const options = React.useMemo(
        () =>
            rows.slice(0, pageSize).map((row, i) => ({
                value: String(i),
                label:
                    "#" +
                    row.revision +
                    (row.updatedAt
                        ? " · " +
                          new Date(row.updatedAt * 1000).toLocaleString(
                              t("en-US", "ru-RU", "uk-UA"),
                          )
                        : "") +
                    " · " +
                    row.name,
            })),
        [rows, t],
    );
    const current = rows[index],
        previous = rows[index + 1];
    const diff = React.useMemo(
        () => (current ? changes(current, previous, t) : []),
        [current, previous, t],
    );
    if (error) {
        return <Text role="alert">{errorMessage(error, t)}</Text>;
    }
    if (!current) {
        return <output>{t("Loading…", "Загрузка…", "Завантаження…")}</output>;
    }
    return (
        <Stack>
            <Group wrap="nowrap" gap="xs">
                <Tool
                    icon={ArrowLeft}
                    label={t("Older versions", "Старые версии", "Старі версії")}
                    disabled={!rows[pageSize]}
                    click={older}
                />
                <Select
                    className="assetName"
                    aria-label={t("Revision", "Версия", "Версія")}
                    data={options}
                    value={String(index)}
                    allowDeselect={false}
                    onChange={select}
                />
                <Tool
                    icon={ArrowRight}
                    label={t("Newer versions", "Новые версии", "Нові версії")}
                    disabled={through === part.revision}
                    click={newer}
                />
            </Group>
            <Text size="sm">
                {previous
                    ? "#" + previous.revision + " → #" + current.revision
                    : t("First version", "Первая версия", "Перша версія")}{" "}
                ·{" "}
                {t(
                    "Stock is calculated separately",
                    "Остаток рассчитывается отдельно",
                    "Залишок розраховується окремо",
                )}
            </Text>
            <Stack gap="xs">
                {diff.length ? (
                    diff.map(({ id, name, before, after }) => (
                        <div key={id} className="assetRow changeRow">
                            <Text size="sm" fw={600}>
                                {name}
                            </Text>
                            <div>
                                {previous && (
                                    <Text size="sm">
                                        <del>{before || "—"}</del>
                                    </Text>
                                )}
                                <Text size="sm">{after || "—"}</Text>
                            </div>
                        </div>
                    ))
                ) : (
                    <Text>{t("No field changes", "Поля не изменились", "Поля не змінилися")}</Text>
                )}
            </Stack>
            <Documents t={t} files={current.documents} />
            <Photos
                compact
                key={current.revision}
                photos={current.photos}
                crops={current.crops}
                name={current.name}
                t={t}
            />
        </Stack>
    );
}
