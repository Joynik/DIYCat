import { Button, FileButton, Group, Stack, Text } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { Download, FileText, Paperclip, X } from "lucide-react";
import * as React from "react";

import { type Attachment, dataUrl, formats, validFiles } from "./cardAssets";
import { CardDialog } from "./CardDialog";
import { errorMessage } from "./errors";
import { LibraryIdentity } from "./libraryIdentity";
import { Tool, type Translate } from "./ui";
const empty: Attachment[] = [];
const clip = <Paperclip size={16} />;
type Props = {
    files?: Attachment[];
    t: Translate;
    change?: (files: Attachment[]) => void;
    busy?: boolean;
    setBusy?: (value: boolean) => void;
};
export function Documents({ files = empty, t, change, busy, setBusy }: Props) {
    const library = React.useContext(LibraryIdentity);
    const [error, fail] = React.useState("");
    const [pending, pick] = React.useState<Attachment | null>(null);
    const [saving, setSaving] = React.useState(false);
    const reading = React.useRef(false);
    const reset = React.useRef<() => void>(null);
    const add = React.useCallback(
        async (selected: File[]) => {
            if (!change || busy || reading.current || !selected.length) {
                return;
            }
            reset.current?.();
            fail("");
            if (!validFiles([...files, ...selected])) {
                fail(
                    t(
                        "Check file types, unique names and limits.",
                        "Проверьте форматы, уникальность имён и лимиты.",
                        "Перевірте формати, унікальність назв і ліміти.",
                    ),
                );
                return;
            }
            reading.current = true;
            setBusy?.(true);
            try {
                const additions = await Promise.all(
                    selected.map(async (file) => {
                        const data = await dataUrl(file);
                        return {
                            name: file.name,
                            size: file.size,
                            key: "data:;base64," + data.slice(data.indexOf(",") + 1),
                        };
                    }),
                );
                change([...files, ...additions]);
            } catch {
                fail(errorMessage("document", t));
            } finally {
                reading.current = false;
                setBusy?.(false);
            }
        },
        [change, busy, setBusy, files, t],
    );
    const cancel = React.useCallback(() => pick(null), []);
    const remove = React.useCallback(() => {
        if (pending && !busy) {
            change?.(files.filter((f) => f !== pending));
            fail("");
            cancel();
        }
    }, [pending, busy, files, change, cancel]);
    const download = React.useCallback(
        async (document: Attachment) => {
            if (!library || saving) {
                return;
            }
            setSaving(true);
            fail("");
            try {
                await invoke("export_document", { ...library, document });
            } catch (e) {
                fail(errorMessage(String(e), t));
            } finally {
                setSaving(false);
            }
        },
        [library, saving, t],
    );
    const actions = React.useMemo(
        () => files.map((file) => ({ save: () => void download(file), remove: () => pick(file) })),
        [files, download],
    );
    if (!library || (!change && !files.length)) {
        return null;
    }
    return (
        <Stack gap="xs">
            <Group justify="space-between">
                <Text fw={600}>
                    {t("Documents", "Документы", "Документи")}
                    {files.length ? " · " + files.length : ""}
                </Text>
                {change && (
                    <FileButton multiple resetRef={reset} accept={formats} onChange={add}>
                        {(button) => (
                            <Button
                                {...button}
                                type="button"
                                variant="default"
                                leftSection={clip}
                                disabled={busy}
                            >
                                {t("Attach", "Прикрепить", "Додати")}
                            </Button>
                        )}
                    </FileButton>
                )}
            </Group>
            {change && (
                <Text size="xs">
                    {t(
                        "PDF, UTF-8 TXT, KiCad · up to 16 files, 16 MiB total",
                        "PDF, TXT в UTF-8, KiCad · до 16 файлов, всего 16 МиБ",
                        "PDF, TXT в UTF-8, KiCad · до 16 файлів, разом 16 МіБ",
                    )}
                </Text>
            )}
            {files.map((file, i) => (
                <Group key={file.name} className="assetRow" wrap="nowrap" gap="xs">
                    <FileText size={18} aria-hidden />
                    <div className="assetName">
                        <Text size="sm" fw={500}>
                            {file.name}
                        </Text>
                        <Text size="xs">
                            {Math.ceil(file.size / 1024)} {t("KiB", "КиБ", "КіБ")}
                            {file.key.startsWith("data:")
                                ? " · " + t("Unsaved", "Не сохранён", "Не збережено")
                                : ""}
                        </Text>
                    </div>
                    {!file.key.startsWith("data:") && (
                        <Tool
                            icon={Download}
                            disabled={saving || busy}
                            label={
                                t("Save a copy", "Сохранить копию", "Зберегти копію") +
                                " · " +
                                file.name
                            }
                            click={actions[i].save}
                        />
                    )}
                    {change && (
                        <Tool
                            disabled={busy}
                            icon={X}
                            label={t("Detach", "Открепить", "Відкріпити") + " · " + file.name}
                            click={actions[i].remove}
                        />
                    )}
                </Group>
            ))}
            {error && (
                <Text role="alert" c="red" size="sm">
                    {error}
                </Text>
            )}
            {pending && (
                <CardDialog
                    opened
                    centered
                    title={t("Detach document?", "Открепить документ?", "Відкріпити документ?")}
                    onClose={cancel}
                >
                    <Stack>
                        <Text className="mediaName">{pending.name}</Text>
                        <Text size="sm">
                            {t(
                                "Saving removes the link. Stored copies remain in the library.",
                                "После сохранения ссылка исчезнет. Сохранённые копии останутся в библиотеке.",
                                "Після збереження посилання зникне. Збережені копії залишаться в бібліотеці.",
                            )}
                        </Text>
                        <Group justify="end">
                            <Button variant="default" onClick={cancel}>
                                {t("Cancel", "Отмена", "Скасувати")}
                            </Button>
                            <Button color="red" onClick={remove}>
                                {t("Detach", "Открепить", "Відкріпити")}
                            </Button>
                        </Group>
                    </Stack>
                </CardDialog>
            )}
        </Stack>
    );
}
