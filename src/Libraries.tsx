import { Alert, Button, Group, Modal, Select, Stack, Text } from "@mantine/core";
import { Database, Folder, Plus, Terminal } from "lucide-react";
import * as React from "react";

import { type LibraryState, maintain, type ScheduledBackup } from "./Backup";
import { CreateLibrary } from "./CreateLibrary";
import { errorMessage } from "./errors";
import type { Location } from "./libraryIdentity";
import { libraryOptions } from "./libraryNames";
import { MediaCheck } from "./MediaCheck";
import type { Library } from "./storage";
import type { Translate } from "./ui";
const addIcon = <Plus size={18} />;
const openIcon = <Folder size={18} />;
const choiceStyles = { dropdown: "libraryDropdown" };
type Change = (
    action: "move" | "switch" | "forget" | "default",
    target?: Location,
) => Promise<void>;

export function Libraries({
    scheduledBackup,
    visible,
    t,
    path,
    uuid,
    open,
    block,
    disabled,
    switched,
}: {
    t: Translate;
    path: string;
    uuid: string;
    open: () => void;
    block: (v: boolean) => void;
    disabled: boolean;
    visible: boolean;
    scheduledBackup?: ScheduledBackup;
    switched: (library: Library) => void;
}) {
    const [creating, create] = React.useState(false);
    const [manage, show] = React.useState(false);
    const [confirm, ask] = React.useState<{ path: string; action: "forget" | "switch" } | null>(
        null,
    );
    const start = React.useCallback(() => create(true), []);
    const close = React.useCallback(() => create(false), []);
    const list = React.useCallback(() => show(true), []);
    const dismiss = React.useCallback(() => show(false), []);
    const cancel = React.useCallback(() => ask(null), []);
    const [state, set] = React.useState<LibraryState | null>(null);
    const [error, fail] = React.useState("");
    const [ready, markReady] = React.useState(false);
    // Keep the previous layout, but never enable a folder from the previous visit.
    if (!visible && (ready || error)) {
        markReady(false);
        show(false);
        create(false);
        ask(null);
        fail("");
    }
    React.useEffect(() => {
        if (!visible) {
            return undefined;
        }
        let active = true;
        void maintain("read")
            .then((v) => {
                if (active) {
                    set(v);
                    markReady(true);
                }
                return v;
            })
            .catch((e: unknown) => {
                if (active) {
                    fail(String(e));
                }
            });
        return () => {
            active = false;
        };
    }, [visible]);
    const change = React.useCallback<Change>(
        async (action, target) => {
            if (!state || !ready || disabled) {
                return;
            }
            block(true);
            fail("");
            try {
                const result = await maintain(
                    action,
                    uuid && path ? { uuid, path } : state.location,
                    undefined,
                    t(
                        "Switch to the verified copy? The original stays in place.",
                        "Перейти на проверенную копию? Исходная библиотека останется на месте.",
                        "Перейти на перевірену копію? Початкова бібліотека залишиться на місці.",
                    ),
                    target,
                );
                if (result?.library) {
                    switched(result.library);
                } else if (result) {
                    set(result);
                }
            } catch (e) {
                fail(String(e));
            } finally {
                block(false);
            }
        },
        [state, ready, disabled, path, uuid, block, t, switched],
    );
    const options = React.useMemo(() => libraryOptions(state), [state]);
    const cli = React.useMemo(
        () => [
            {
                value: "active",
                label: t("Follow the open library", "Как в приложении", "Як у застосунку"),
            },
            ...options,
        ],
        [t, options],
    );
    const chooseCli = React.useCallback(
        (value: string | null) => {
            const target = options.find((o) => o.value === value);
            if (target || value === "active") {
                void change("default", target?.location);
            }
        },
        [options, change],
    );
    const choose = React.useCallback(
        (value: string | null) => {
            if (value && value !== path) {
                ask({ path: value, action: "switch" });
            }
        },
        [path],
    );
    const forget = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) =>
            ask({ path: e.currentTarget.value, action: "forget" }),
        [],
    );
    const selected = options.find((o) => o.value === confirm?.path);
    const apply = React.useCallback(() => {
        if (selected && confirm) {
            void change(confirm.action, selected.location);
        }
        ask(null);
        show(false);
    }, [selected, change, confirm]);
    const move = React.useCallback(() => void change("move"), [change]);
    const appLabel = t("Application library", "Библиотека приложения", "Бібліотека застосунку");
    const cliLabel = t("CLI library", "Библиотека для CLI", "Бібліотека для CLI");
    const forgetLabel = t("Forget folder", "Убрать из списка", "Прибрати зі списку");
    const manageLabel = t("Libraries", "Библиотеки", "Бібліотеки");
    const locked = disabled || !ready;
    return (
        <Stack className="librarySettings">
            {options.length > 0 && (
                <div className="librarySelectors">
                    <div className="libraryChoice">
                        <span className="librarySymbol">
                            <Database size={20} />
                        </span>
                        <div>
                            <b>{appLabel}</b>
                            <small>
                                {t(
                                    "Stores components, projects and notes.",
                                    "Здесь хранятся компоненты, проекты и заметки.",
                                    "Тут зберігаються компоненти, проєкти й нотатки.",
                                )}
                            </small>
                        </div>
                        <Select
                            aria-label={appLabel}
                            data={options}
                            value={uuid ? path : null}
                            placeholder={t("Choose", "Выбрать", "Вибрати")}
                            allowDeselect={false}
                            checkIconPosition="right"
                            classNames={choiceStyles}
                            onChange={choose}
                            disabled={locked}
                        />
                    </div>
                    <div className="libraryChoice">
                        <span className="librarySymbol">
                            <Terminal size={20} />
                        </span>
                        <div>
                            <b>{cliLabel}</b>
                            <small>
                                {t(
                                    "Used for terminal commands.",
                                    "Используется для команд в терминале.",
                                    "Використовується для команд у терміналі.",
                                )}
                            </small>
                        </div>
                        <Select
                            aria-label={cliLabel}
                            data={cli}
                            value={state?.cliDefault?.path ?? "active"}
                            allowDeselect={false}
                            checkIconPosition="right"
                            classNames={choiceStyles}
                            onChange={chooseCli}
                            disabled={locked}
                        />
                    </div>
                </div>
            )}
            <Group gap="xs">
                <Button disabled={disabled} onClick={start} leftSection={addIcon}>
                    {t("Create library", "Создать библиотеку", "Створити бібліотеку")}
                </Button>
                <Button variant="default" disabled={disabled} onClick={open} leftSection={openIcon}>
                    {t("Open folder", "Открыть папку", "Відкрити папку")}
                </Button>
                {options.length > 1 && (
                    <Button
                        ml="auto"
                        variant="subtle"
                        color="gray"
                        disabled={locked}
                        onClick={list}
                    >
                        {manageLabel} · {options.length}
                    </Button>
                )}
            </Group>
            {!uuid && (
                <Text size="sm">
                    {t(
                        "Open a folder containing catalog.sqlite3.",
                        "Откройте папку с файлом catalog.sqlite3.",
                        "Відкрийте папку з файлом catalog.sqlite3.",
                    )}
                </Text>
            )}
            {creating && (
                <CreateLibrary
                    scheduledBackup={scheduledBackup}
                    t={t}
                    switched={switched}
                    close={close}
                    block={block}
                />
            )}
            {manage && !confirm && (
                <Modal centered opened onClose={dismiss} title={manageLabel}>
                    <Stack>
                        {options.map(({ label, value }) => (
                            <Group key={value} wrap="nowrap">
                                <Text flex={1} truncate="end">
                                    {label}
                                </Text>
                                {value === state?.location?.path ? (
                                    <Text size="sm">{t("Open", "Открыта", "Відкрита")}</Text>
                                ) : value === state?.cliDefault?.path ? (
                                    <Text size="sm">{cliLabel}</Text>
                                ) : (
                                    <Button variant="default" value={value} onClick={forget}>
                                        {forgetLabel}
                                    </Button>
                                )}
                            </Group>
                        ))}
                    </Stack>
                </Modal>
            )}
            {selected && confirm && (
                <Modal
                    centered
                    opened
                    onClose={cancel}
                    title={
                        confirm.action === "switch"
                            ? t(
                                  "Open another library?",
                                  "Открыть другую библиотеку?",
                                  "Відкрити іншу бібліотеку?",
                              )
                            : forgetLabel
                    }
                >
                    <Stack>
                        <b>{selected.label}</b>
                        <Text size="sm">
                            {confirm.action === "switch"
                                ? t(
                                      "The current library stays in the list.",
                                      "Текущая библиотека останется в списке.",
                                      "Поточна бібліотека залишиться у списку.",
                                  )
                                : t(
                                      "All files stay in the folder.",
                                      "Все файлы останутся в папке.",
                                      "Усі файли залишаться в папці.",
                                  )}
                        </Text>
                        <Group justify="end">
                            <Button variant="default" onClick={cancel}>
                                {t("Cancel", "Отмена", "Скасувати")}
                            </Button>
                            <Button disabled={locked} onClick={apply}>
                                {confirm.action === "switch"
                                    ? t("Open", "Открыть", "Відкрити")
                                    : forgetLabel}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
            {error && (
                <Alert role="alert" color="red" variant="outline">
                    {errorMessage(error, t)}
                </Alert>
            )}
            {uuid && (
                <>
                    <h2>{t("Library files", "Файлы библиотеки", "Файли бібліотеки")}</h2>
                    <MediaCheck
                        visible={visible}
                        key={path}
                        path={path}
                        uuid={uuid}
                        t={t}
                        locked={disabled}
                    />
                    <div className="optionRow">
                        <div>
                            <b>
                                {t(
                                    "Change location",
                                    "Изменить расположение",
                                    "Змінити розташування",
                                )}
                            </b>
                            <small>
                                {t(
                                    "Keeps the original folder",
                                    "Исходная папка сохранится",
                                    "Початкова папка збережеться",
                                )}
                            </small>
                        </div>
                        <Button
                            variant="default"
                            disabled={disabled || !state || !ready}
                            onClick={move}
                        >
                            {t("Choose folder", "Выбрать папку", "Вибрати папку")}
                        </Button>
                    </div>
                </>
            )}
        </Stack>
    );
}
