import { Alert, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { Database, Folder } from "lucide-react";
import * as React from "react";

import type { ScheduledBackup } from "./Backup";
import { errorMessage } from "./errors";
import { folderName } from "./libraryNames";
import type { Library } from "./storage";
import type { Translate } from "./ui";

const folderIcon = <Folder size={18} />;
const order: NonNullable<React.ComponentProps<typeof TextInput>["inputWrapperOrder"]> = [
    "label",
    "input",
    "description",
    "error",
];
export function CreateLibrary({
    scheduledBackup,
    t,
    close,
    switched,
    block,
}: {
    scheduledBackup?: ScheduledBackup;
    t: Translate;
    close: () => void;
    switched: (lib: Library) => void;
    block: (v: boolean) => void;
}) {
    const [path, setPath] = React.useState("");
    const [name, setName] = React.useState("");
    const [busy, setBusy] = React.useState(false);
    const [waiting, setWaiting] = React.useState(false);
    const [error, fail] = React.useState("");
    const pick = React.useCallback(async () => {
        setBusy(true);
        try {
            const folder = await invoke<string | null>("choose_library", { create: true });
            if (folder) {
                if (!name.trim() || name === folderName(path)) {
                    setName(folderName(folder).slice(0, 80));
                }
                setPath(folder);
                fail("");
            }
        } catch (e) {
            fail(String(e));
        } finally {
            setBusy(false);
        }
    }, [name, path]);
    const save = React.useCallback(
        async (event: React.FormEvent) => {
            event.preventDefault();
            if (!path || !name.trim() || busy) {
                return;
            }
            setBusy(true);
            block(true);
            try {
                const archive = scheduledBackup?.current;
                if (archive) {
                    setWaiting(true);
                    await archive;
                    setWaiting(false);
                }
                const lib = await invoke<Library>("create_library", { path, name: name.trim() });
                close();
                switched(lib);
            } catch (e) {
                fail(String(e));
                setPath("");
            } finally {
                setBusy(false);
                block(false);
            }
        },
        [path, name, busy, block, close, switched, scheduledBackup],
    );
    const update = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => setName(e.currentTarget.value),
        [],
    );
    const title = t("Create library", "Создать библиотеку", "Створити бібліотеку");
    const heading = React.useMemo(
        () => (
            <Group wrap="nowrap">
                <span className="librarySymbol">
                    <Database size={20} />
                </span>
                <div>
                    <b>{title}</b>
                    <Text size="sm" c="dimmed">
                        {t(
                            "Choose an empty folder for the new database.",
                            "Выберите пустую папку для новой базы.",
                            "Виберіть порожню папку для нової бази.",
                        )}
                    </Text>
                </div>
            </Group>
        ),
        [title, t],
    );
    return (
        <Modal
            opened
            centered
            size={560}
            onClose={close}
            closeOnEscape={!busy}
            closeOnClickOutside={!busy}
            withCloseButton={!busy}
            title={heading}
        >
            <form onSubmit={save}>
                <Stack gap="lg">
                    <Group align="end" wrap="nowrap">
                        <TextInput
                            flex={1}
                            miw={0}
                            readOnly
                            leftSection={folderIcon}
                            value={path}
                            title={path}
                            label={t("Folder", "Папка", "Папка")}
                        />
                        <Button variant="default" disabled={busy} onClick={pick}>
                            {t("Choose…", "Выбрать…", "Вибрати…")}
                        </Button>
                    </Group>
                    <TextInput
                        label={t("Name", "Название", "Назва")}
                        description={t(
                            "The folder name is editable.",
                            "Берём имя папки. Его можно изменить.",
                            "Беремо назву папки. Її можна змінити.",
                        )}
                        inputWrapperOrder={order}
                        value={name}
                        onChange={update}
                        disabled={busy}
                        maxLength={80}
                    />
                    {waiting && (
                        <output>
                            {t(
                                "The library will be created when the backup finishes.",
                                "Библиотека будет создана после завершения резервного копирования.",
                                "Бібліотеку буде створено після завершення резервного копіювання.",
                            )}
                        </output>
                    )}
                    {error && (
                        <Alert color="red" role="alert">
                            {errorMessage(error, t)}
                        </Alert>
                    )}
                    <Group justify="end">
                        <Button variant="default" onClick={close} disabled={busy}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button type="submit" disabled={!path || !name.trim() || busy}>
                            {t("Create", "Создать", "Створити")}
                        </Button>
                    </Group>
                </Stack>
            </form>
        </Modal>
    );
}
