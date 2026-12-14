import { Button, Group, Modal, Stack } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import { errorMessage } from "./errors";
import type { Translate } from "./ui";
type Report = { referenced: number; broken: string[]; unused: string[]; removed: number };
export function MediaCheck({ uuid, t, locked }: { uuid: string; t: Translate; locked: boolean }) {
    const [report, set] = React.useState<Report | null>(null);
    const [review, show] = React.useState(false);
    const [busy, wait] = React.useState(false);
    const [error, fail] = React.useState("");
    const run = React.useCallback(
        async (confirmed: string[] | null) => {
            wait(true);
            fail("");
            set(null);
            show(false);
            try {
                set(await invoke<Report>("inspect_media", { uuid, confirmed }));
            } catch (reason) {
                fail(String(reason));
            } finally {
                wait(false);
            }
        },
        [uuid],
    );
    const scan = React.useCallback(() => void run(null), [run]);
    const open = React.useCallback(() => show(true), []);
    const close = React.useCallback(() => show(false), []);
    const clean = React.useCallback(() => {
        if (report) {
            void run(report.unused);
        }
    }, [report, run]);
    return (
        <Stack>
            <Button variant="default" disabled={locked} loading={busy} onClick={scan}>
                {t("Check photos", "Проверить фотографии", "Перевірити фотографії")}
            </Button>
            {error && <p role="alert">{errorMessage(error, t)}</p>}
            {report && (
                <>
                    <small>
                        {t("Referenced", "В использовании", "У використанні")} · {report.referenced}{" "}
                        /{" "}
                        {t(
                            "Missing or damaged",
                            "Нет файла или повреждён",
                            "Відсутні або пошкоджені",
                        )}{" "}
                        · {report.broken.length} /{" "}
                        {t("Unused", "Не используются", "Не використовуються")} ·{" "}
                        {report.unused.length}
                    </small>
                    {report.broken.length > 0 && (
                        <details>
                            <summary>
                                {t(
                                    "Check these files",
                                    "Проверьте эти файлы",
                                    "Перевірте ці файли",
                                )}
                            </summary>
                            {report.broken.map((name) => (
                                <p key={name}>{name}</p>
                            ))}
                        </details>
                    )}
                    {report.removed > 0 && (
                        <small>
                            {t("Removed", "Удалено", "Видалено")} · {report.removed}
                        </small>
                    )}
                    {report.unused.length > 0 && !report.broken.length && (
                        <Button variant="default" disabled={locked} onClick={open}>
                            {t(
                                "Review unused photos",
                                "Показать неиспользуемые фото",
                                "Переглянути невикористані фото",
                            )}
                        </Button>
                    )}
                    <Modal
                        opened={review}
                        onClose={close}
                        title={t(
                            "Delete unused photos?",
                            "Удалить неиспользуемые фотографии?",
                            "Видалити невикористані фотографії?",
                        )}
                    >
                        <Stack>
                            <p>
                                {t(
                                    "These files are not linked to cards, revisions or projects. Deletion is permanent.",
                                    "На эти файлы не ссылаются карточки, их версии и проекты. Удаление необратимо.",
                                    "Ці файли не пов’язані з картками, їх версіями й проєктами. Видалення незворотне.",
                                )}
                            </p>
                            {report.unused.map((name) => (
                                <code className="mediaName" key={name}>
                                    {name}
                                </code>
                            ))}
                            <Group justify="end">
                                <Button variant="default" onClick={close} data-autofocus>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button color="red" disabled={locked} onClick={clean}>
                                    {t("Delete", "Удалить", "Видалити")} · {report.unused.length}
                                </Button>
                            </Group>
                        </Stack>
                    </Modal>
                </>
            )}
        </Stack>
    );
}
