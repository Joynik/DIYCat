import { Button, Group, NumberInput, Select, Stack, Switch } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import type { Translate } from "./ui";

const hours = Array.from({ length: 24 }, (_, i) => ({
    value: String(i),
    label: String(i).padStart(2, "0") + ":00",
}));
type Policy = { startup: boolean; exit: boolean; daily: boolean; hour: number; keep: number };
type State = { policy: Policy; folder?: string; last?: string };
function maintain(action: string, policy?: Policy) {
    const now = new Date();
    return invoke<State | null>("maintenance", {
        action,
        policy,
        clock: [now.toDateString(), now.getHours()],
    });
}
export function useSchedule(uuid: string, fail: (s: string) => void) {
    React.useEffect(() => {
        if (!uuid) {
            return undefined;
        }
        let active = true;
        const check = async (action: string) => {
            try {
                await maintain(action);
            } catch (e) {
                if (active) {
                    fail(String(e));
                }
            }
        };
        void check("startup");
        const timer = setInterval(() => void check("daily"), 60000);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [uuid, fail]);
}
export function Backup({
    t,
    disabled,
    connected,
}: {
    t: Translate;
    disabled: boolean;
    connected: boolean;
}) {
    const [state, set] = React.useState<State | null>(null);
    const [error, fail] = React.useState("");
    const [busy, wait] = React.useState(false);
    const run = React.useCallback(async (action: string, policy?: Policy) => {
        wait(true);
        fail("");
        try {
            const result = await maintain(action, policy);
            if (result) {
                if (action === "move" || action === "restore") {
                    window.location.reload();
                    return;
                }
                set(result);
            }
        } catch (e) {
            fail(String(e));
        } finally {
            wait(false);
        }
    }, []);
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
    const save = React.useCallback(() => void run("policy", p), [run, p]);
    return (
        <Stack>
            <Group>
                {connected && (
                    <Button
                        variant="default"
                        disabled={busy || disabled}
                        value="move"
                        onClick={click}
                    >
                        {t("Copy and switch", "Перенести с копией", "Перенести з копією")}
                    </Button>
                )}
                <Button
                    variant="default"
                    disabled={busy || disabled}
                    value="restore"
                    onClick={click}
                >
                    {t("Restore ZIP", "Восстановить ZIP", "Відновити ZIP")}
                </Button>
            </Group>
            {connected && (
                <>
                    <b>{t("Backups", "Резервные копии", "Резервні копії")}</b>
                    <Button variant="default" disabled={busy} value="destination" onClick={click}>
                        {t(
                            "Choose folder · Google Drive",
                            "Выбрать папку · Google Drive",
                            "Вибрати папку · Google Drive",
                        )}
                    </Button>
                    {state?.folder && p && (
                        <>
                            <small>{state.folder}</small>
                            <Switch
                                disabled={busy}
                                label={t("On launch", "При запуске", "Під час запуску")}
                                checked={p.startup}
                                name="startup"
                                onChange={toggle}
                            />
                            <Switch
                                disabled={busy}
                                label={t("On quit", "При выходе", "Під час виходу")}
                                checked={p.exit}
                                name="exit"
                                onChange={toggle}
                            />
                            <Switch
                                disabled={busy}
                                label={t("Daily", "Ежедневно", "Щодня")}
                                checked={p.daily}
                                name="daily"
                                onChange={toggle}
                            />
                            <Group grow>
                                <Select
                                    data={hours}
                                    allowDeselect={false}
                                    disabled={busy || !p.daily}
                                    label={t(
                                        "Local hour",
                                        "Час по местному времени",
                                        "Місцева година",
                                    )}
                                    value={String(p.hour)}
                                    onChange={hour}
                                />
                                <NumberInput
                                    disabled={busy}
                                    label={t(
                                        "Keep last",
                                        "Хранить последних",
                                        "Зберігати останніх",
                                    )}
                                    min={1}
                                    max={1000}
                                    allowDecimal={false}
                                    value={p.keep}
                                    onChange={keep}
                                    onBlur={save}
                                />
                            </Group>
                            <Button disabled={busy} value="manual" onClick={click}>
                                {t("Back up now", "Создать копию", "Створити копію")}
                            </Button>
                            <small>{state.last}</small>
                        </>
                    )}
                </>
            )}
            {error && <span role="alert">{error}</span>}
        </Stack>
    );
}
