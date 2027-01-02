import { ActionIcon, Button, Group, NumberInput, Select, Stack, Switch } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { FolderClosed, Minus, Plus } from "lucide-react";
import * as React from "react";

import { errorMessage } from "./errors";
import type { Location } from "./libraryIdentity";
import type { Translate } from "./ui";

const hours = Array.from({ length: 24 }, (_, i) => ({
    value: String(i),
    label: String(i).padStart(2, "0") + ":00",
}));
type Policy = { startup: boolean; exit: boolean; daily: boolean; hour: number; keep: number };

export type LibraryState = {
    names?: Record<string, string>;
    libraries?: Location[];
    cliDefault?: Location | null;
    location: Location | null;
    library?: import("./storage").Library;
    policy: Policy;
    folder?: string;
    last?: string;
    modified?: number;
    bytes?: number;
    unavailable?: boolean;
};
export function maintain(
    action: string,
    expected?: Location | null,
    policy?: Policy,
    confirmation?: string,
    target?: Location,
) {
    const now = new Date();
    return invoke<LibraryState | null>("maintenance", {
        action,
        expected,
        target,
        confirmation,
        policy,
        clock: [now.toDateString(), now.getHours()],
    });
}
export type ScheduledBackup = React.RefObject<Promise<void> | null>;
export function useSchedule(
    uuid: string,
    path: string,
    fail: (s: string) => void,
    busy: boolean,
): ScheduledBackup {
    const pending = React.useRef<Promise<void> | null>(null);
    const writing = React.useEffectEvent(() => busy);
    React.useEffect(() => {
        if (!uuid) {
            return undefined;
        }
        let active = true;
        const check = async (action: string) => {
            try {
                await maintain(action, { uuid, path });
            } catch (e) {
                if (active) {
                    fail(String(e));
                }
            }
        };
        // The maintenance command holds the writer lock until its promise settles.
        const run = (action: "startup" | "daily") => {
            pending.current = check(action).finally(() => {
                if (active) {
                    pending.current = null;
                }
            });
        };
        run("startup");
        const timer = setInterval(() => {
            if (!writing() && !pending.current) {
                run("daily");
            }
        }, 60000);
        return () => {
            active = false;
            pending.current = null;
            clearInterval(timer);
        };
    }, [uuid, path, fail]);
    return pending;
}
export function Backup({
    t,
    disabled,
    connected,
    uuid,
    path,
    block,
    switched,
}: {
    t: Translate;
    disabled: boolean;
    connected: boolean;
    uuid?: string;
    path?: string;
    block: (value: boolean) => void;
    switched: (data: import("./storage").Library) => void;
}) {
    const [state, set] = React.useState<LibraryState | null>(null);
    const [error, fail] = React.useState("");
    const [busy, wait] = React.useState(false);
    const run = React.useCallback(
        async (action: string, policy?: Policy) => {
            if (!state) {
                return;
            }
            block(true);
            wait(true);
            fail("");
            try {
                const result = await maintain(
                    action,
                    uuid && path ? { uuid, path } : state.location,
                    policy,
                    t(
                        "Switch to the verified copy? The original library will stay in its folder.",
                        "Переключиться на проверенную копию? Исходная библиотека останется в своей папке.",
                        "Перейти до перевіреної копії? Початкова бібліотека залишиться у своїй папці.",
                    ),
                );
                if (result) {
                    if (result.library) {
                        switched(result.library);
                        return;
                    }
                    set(result);
                }
            } catch (e) {
                fail(String(e));
            } finally {
                block(false);
                wait(false);
            }
        },
        [state, block, t, switched, uuid, path],
    );
    React.useEffect(() => {
        void maintain("read")
            .then(set)
            .catch((e: unknown) => fail(String(e)));
    }, []);
    const click = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => void run(e.currentTarget.value),
        [run],
    );
    const p = state?.policy;
    const toggle = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            if (p) {
                void run("policy", { ...p, [e.currentTarget.name]: e.currentTarget.checked });
            }
        },
        [run, p],
    );
    const hour = React.useCallback(
        (v: string | null) => {
            if (p && v !== null) {
                void run("policy", { ...p, hour: Number(v) });
            }
        },
        [p, run],
    );
    const keep = React.useCallback(
        (v: string | number) => {
            if (p && v !== "") {
                set((s) => s && { ...s, policy: { ...p, keep: Number(v) } });
            }
        },
        [p],
    );
    const adjust = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            if (p) {
                void run("policy", {
                    ...p,
                    keep: Math.min(1000, Math.max(1, p.keep + Number(e.currentTarget.value))),
                });
            }
        },
        [run, p],
    );
    const save = React.useCallback(() => void run("policy", p), [run, p]);
    return (
        <Stack className="backupOptions">
            {connected && (
                <>
                    <b>{t("Storage location", "Место хранения копий", "Місце зберігання копій")}</b>
                    <Group className="destination">
                        <FolderClosed size={36} strokeWidth={1.4} />
                        <div className="libraryPath">
                            <b>
                                {state?.folder ||
                                    t(
                                        "Choose a folder outside your libraries to enable automatic backups.",
                                        "Для автоматических копий выберите папку за пределами всех библиотек.",
                                        "Для автоматичних копій виберіть папку поза всіма бібліотеками.",
                                    )}
                            </b>
                            <small>
                                {t("For all libraries", "Для всех библиотек", "Для всіх бібліотек")}
                            </small>
                        </div>
                        <Group>
                            <Button
                                variant="default"
                                disabled={busy || !state}
                                value="destination"
                                onClick={click}
                            >
                                {state?.folder
                                    ? t("Change", "Изменить", "Змінити")
                                    : t("Choose folder", "Выбрать папку", "Вибрати папку")}
                            </Button>
                            {state?.folder && (
                                <Button
                                    variant="default"
                                    disabled={busy || state.unavailable}
                                    value="open_destination"
                                    onClick={click}
                                >
                                    {t("Open", "Открыть", "Відкрити")}
                                </Button>
                            )}
                        </Group>
                    </Group>
                    {state?.unavailable && (
                        <span role="alert">
                            {t(
                                "Backup folder unavailable",
                                "Папка копий недоступна",
                                "Папка копій недоступна",
                            )}
                        </span>
                    )}
                    {state?.folder && p && (
                        <>
                            {state.last && (
                                <div className="backupInfo" title={state.last}>
                                    <span>
                                        {t("Last backup", "Последняя копия", "Остання копія")}
                                    </span>
                                    <b>
                                        {state.modified
                                            ? new Date(state.modified).toLocaleString()
                                            : t("Unavailable", "Недоступна", "Недоступна")}
                                    </b>
                                    <span>
                                        {t("Archive size", "Размер архива", "Розмір архіву")}
                                    </span>
                                    <b>
                                        {typeof state.bytes === "number"
                                            ? (state.bytes / 1048576).toLocaleString(undefined, {
                                                  maximumFractionDigits: 2,
                                              }) +
                                              " " +
                                              t("MB", "МБ", "МБ")
                                            : "—"}
                                    </b>
                                </div>
                            )}
                            <b>
                                {t("Schedule for", "Расписание для", "Розклад для")} «
                                {path?.split("/").pop()}»
                            </b>
                            <Switch
                                labelPosition="left"
                                disabled={busy}
                                label={t("On launch", "При запуске", "Під час запуску")}
                                checked={p.startup}
                                name="startup"
                                onChange={toggle}
                            />
                            <Switch
                                labelPosition="left"
                                disabled={busy}
                                label={t("On quit", "При выходе", "Під час виходу")}
                                checked={p.exit}
                                name="exit"
                                onChange={toggle}
                            />
                            <div className="optionRow">
                                <div className="spacer">
                                    <b>{t("Daily", "Ежедневно", "Щодня")}</b>
                                    <small>
                                        {t(
                                            "While the app is open",
                                            "Пока приложение открыто",
                                            "Поки застосунок відкритий",
                                        )}
                                    </small>
                                </div>
                                <Select
                                    data={hours}
                                    allowDeselect={false}
                                    disabled={busy || !p.daily}
                                    aria-label={t(
                                        "Local hour",
                                        "Час по местному времени",
                                        "Місцева година",
                                    )}
                                    value={String(p.hour)}
                                    onChange={hour}
                                />
                                <Switch
                                    disabled={busy}
                                    aria-label={t("Daily", "Ежедневно", "Щодня")}
                                    checked={p.daily}
                                    name="daily"
                                    onChange={toggle}
                                />
                            </div>
                            <div className="optionRow">
                                <div className="spacer">
                                    <b>
                                        {t("Keep archives", "Хранить архивов", "Зберігати архівів")}
                                    </b>
                                    <small>
                                        {t(
                                            "Only for this library",
                                            "Только для этой библиотеки",
                                            "Лише для цієї бібліотеки",
                                        )}
                                    </small>
                                </div>
                                <ActionIcon
                                    value="-1"
                                    aria-label={t("Decrease", "Уменьшить", "Зменшити")}
                                    onClick={adjust}
                                    disabled={busy || p.keep <= 1}
                                >
                                    <Minus size={16} />
                                </ActionIcon>
                                <NumberInput
                                    disabled={busy}
                                    aria-label={t(
                                        "Keep archives",
                                        "Хранить архивов",
                                        "Зберігати архівів",
                                    )}
                                    min={1}
                                    max={1000}
                                    allowDecimal={false}
                                    value={p.keep}
                                    onChange={keep}
                                    onBlur={save}
                                    hideControls
                                    variant="unstyled"
                                />
                                <ActionIcon
                                    value="1"
                                    aria-label={t("Increase", "Увеличить", "Збільшити")}
                                    onClick={adjust}
                                    disabled={busy || p.keep >= 1000}
                                >
                                    <Plus size={16} />
                                </ActionIcon>
                            </div>
                        </>
                    )}
                </>
            )}
            <Group justify="end">
                <Button
                    variant="default"
                    disabled={!state || busy || disabled}
                    value="restore"
                    onClick={click}
                >
                    {t("Restore ZIP", "Восстановить ZIP", "Відновити ZIP")}
                </Button>
                {connected && state?.folder && (
                    <Button disabled={busy || state.unavailable} value="manual" onClick={click}>
                        {t("Back up now", "Создать копию", "Створити копію")}
                    </Button>
                )}
            </Group>
            {error && <span role="alert">{errorMessage(error, t)}</span>}
        </Stack>
    );
}
