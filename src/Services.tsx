import {
    Accordion,
    Button,
    Checkbox,
    Group,
    PasswordInput,
    Select,
    Stack,
    TextInput,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeftRight, Database, Image } from "lucide-react";
import * as React from "react";

import { desktop } from "./storage";
import type { Translate } from "./ui";

type Props = { block: (value: boolean) => void; uuid: string; path: string; t: Translate };
const kinds = ["rates", "database", "images"] as const;
type Kind = (typeof kinds)[number];
const icons = { rates: ArrowLeftRight, database: Database, images: Image };
const local = { remote: false, endpoint: "" };
type Connection = typeof local;
function Provider({
    block,
    uuid,
    path,
    t,
    kind,
    close,
    open,
}: { kind: Kind; close: () => void; open: boolean } & Props) {
    const [active, show] = React.useState<Connection>(local);
    const [draft, edit] = React.useState(local);
    const [key, setKey] = React.useState("");
    const [password, setPassword] = React.useState("");
    const [confirm, accept] = React.useState(false);
    const [status, setStatus] = React.useState<"idle" | "busy" | "ok" | "failed">("idle");
    const [loaded, ready] = React.useState(!desktop);
    const db = kind === "database",
        images = kind === "images";
    const Icon = icons[kind];
    const label = db
        ? t("Database", "База данных", "База даних")
        : images
          ? t("Images", "Изображения", "Зображення")
          : t("Exchange rates", "Курсы валют", "Курси валют");
    const options = React.useMemo(
        () => [
            {
                value: "local",
                label: db
                    ? "SQLite"
                    : images
                      ? t("On disk", "На диске", "На диску")
                      : t("Minfin · Web page", "Минфин · Со страницы", "Мінфін · Зі сторінки"),
            },
            { value: "remote", label: db ? "libSQL" : images ? "Cloudinary" : "Minfin · API" },
        ],
        [db, images, t],
    );
    const unavailable = !uuid && kind !== "rates";
    const expected = React.useMemo(() => (uuid ? { uuid, path } : null), [uuid, path]);
    React.useEffect(() => {
        if (!desktop || unavailable) {
            return undefined;
        }
        let live = true;
        invoke<Connection>("service", {
            request: { expected, kind, action: "read", endpoint: "", secret: "", remote: false },
        })
            .then((value) => {
                if (live) {
                    show(value);
                    edit(value);
                    ready(true);
                }
                return value;
            })
            .catch(() => {
                if (live) {
                    setStatus("failed");
                }
            });
        return () => {
            live = false;
        };
    }, [expected, kind, unavailable]);
    const [wasOpen, mark] = React.useState(open);
    if (wasOpen !== open) {
        mark(open);
        if (!open) {
            edit(active);
            setPassword("");
            setKey("");
            accept(false);
            if (loaded) {
                setStatus("idle");
            }
        }
    }
    const reuse =
        kind !== "rates" &&
        !!active.endpoint &&
        active.endpoint === draft.endpoint.trim() &&
        !key.trim() &&
        !password.trim();
    const savedHint = reuse
        ? t("Saved in Keychain", "Сохранено в Связке ключей", "Збережено у В’язці ключів")
        : undefined;
    const run = React.useCallback(
        async (action: "test" | "save") => {
            block(true);
            setStatus("busy");
            try {
                const result = await invoke<Connection>("service", {
                    request: {
                        expected,
                        kind,
                        action,
                        ...draft,
                        confirmed: confirm,
                        endpoint: draft.remote ? draft.endpoint.trim() : "",
                        secret:
                            draft.remote && !reuse
                                ? (images ? key.trim() + ":" : "") + password.trim()
                                : "",
                    },
                });
                if (action === "save") {
                    show(result);
                    close();
                }
                setStatus("ok");
            } catch {
                setStatus("failed");
            } finally {
                block(false);
            }
        },
        [block, expected, kind, draft, images, key, password, close, confirm, reuse],
    );
    const symbol = React.useMemo(() => <Icon size={18} />, [Icon]);
    const choose = React.useCallback(
        (v: string | null) => {
            edit({ ...draft, remote: v === "remote" });
            setStatus("idle");
            accept(false);
        },
        [draft],
    );
    const changeEndpoint = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            edit({ ...draft, endpoint: e.currentTarget.value });
            setStatus("idle");
            accept(false);
        },
        [draft],
    );
    const changeKey = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setKey(e.currentTarget.value);
        setStatus("idle");
    }, []);
    const changePassword = React.useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setPassword(e.currentTarget.value);
        setStatus("idle");
    }, []);
    const confirmChange = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => accept(e.currentTarget.checked),
        [],
    );
    const test = React.useCallback(() => void run("test"), [run]);
    const save = React.useCallback(() => void run("save"), [run]);
    const busy = status === "busy";
    const invalid =
        draft.remote &&
        !reuse &&
        (!password.trim() ||
            (images && !key.trim()) ||
            (kind !== "rates" && !draft.endpoint.trim()));
    return (
        <Accordion.Item value={kind}>
            <Accordion.Control icon={symbol}>
                <Group justify="space-between">
                    <b>{label}</b>
                    <small>{options[Number(active.remote)].label}</small>
                </Group>
            </Accordion.Control>
            <Accordion.Panel>
                {unavailable ? (
                    <small>
                        {t(
                            "Open a library first",
                            "Сначала откройте библиотеку",
                            "Спочатку відкрийте бібліотеку",
                        )}
                    </small>
                ) : (
                    <Stack gap="lg">
                        <Select
                            disabled={!loaded || busy || !desktop}
                            label={label}
                            data={options}
                            allowDeselect={false}
                            value={draft.remote ? "remote" : "local"}
                            onChange={choose}
                        />
                        {draft.remote ? (
                            <>
                                {(db || images) && (
                                    <TextInput
                                        disabled={busy}
                                        autoComplete="off"
                                        label={db ? "URL" : "Cloud name"}
                                        value={draft.endpoint}
                                        onChange={changeEndpoint}
                                    />
                                )}
                                {images && (
                                    <PasswordInput
                                        label="API key"
                                        placeholder={savedHint}
                                        autoComplete="off"
                                        disabled={busy}
                                        value={key}
                                        onChange={changeKey}
                                    />
                                )}
                                <PasswordInput
                                    autoComplete="new-password"
                                    disabled={busy}
                                    label={db ? "Auth token" : images ? "API secret" : "API key"}
                                    placeholder={savedHint}
                                    value={password}
                                    onChange={changePassword}
                                />
                                <small>
                                    {db
                                        ? t(
                                              "The local file remains a cache. Only catalog records sync, up to 12 MiB.",
                                              "Локальный файл остаётся кешем. Синхронизируются только записи каталога до 12 МиБ.",
                                              "Локальний файл залишається кешем. Синхронізуються лише записи каталогу до 12 МіБ.",
                                          )
                                        : images
                                          ? t(
                                                "Upload new images and keep local copies.",
                                                "Новые изображения загружаются в Cloudinary. Копии остаются на диске.",
                                                "Нові зображення завантажуються в Cloudinary. Копії залишаються на диску.",
                                            )
                                          : t(
                                                "Latest interbank ask, USD and EUR",
                                                "Последний курс продажи на межбанке, USD и EUR",
                                                "Останній курс продажу на міжбанку, USD та EUR",
                                            )}
                                </small>
                                {db && (
                                    <Checkbox
                                        disabled={busy}
                                        checked={confirm}
                                        onChange={confirmChange}
                                        label={t(
                                            "Send this catalog to the specified server",
                                            "Отправить этот каталог на указанный сервер",
                                            "Надіслати цей каталог на вказаний сервер",
                                        )}
                                    />
                                )}
                            </>
                        ) : kind === "rates" ? (
                            <small>
                                {t(
                                    "Public cash rates without a key",
                                    "Наличные курсы без ключа",
                                    "Готівкові курси без ключа",
                                )}
                            </small>
                        ) : (
                            <small className="libraryPath">
                                {path}/{db ? "catalog.sqlite3" : "images"}
                            </small>
                        )}
                        {status === "failed" && (
                            <span role="alert">
                                {t(
                                    "Check the connection, credentials and catalog version.",
                                    "Проверьте соединение, ключи и версию каталога.",
                                    "Перевірте з’єднання, ключі та версію каталогу.",
                                )}
                            </span>
                        )}
                        {status === "ok" && (
                            <output>
                                {t("Connected", "Соединение установлено", "З’єднання встановлено")}
                            </output>
                        )}
                        {desktop && (
                            <Group justify="end">
                                <Button variant="subtle" disabled={busy} onClick={close}>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button
                                    variant="default"
                                    disabled={invalid || busy || !loaded}
                                    onClick={test}
                                >
                                    {t("Test", "Проверить", "Перевірити")}
                                </Button>
                                <Button
                                    disabled={
                                        invalid || !loaded || (draft.remote && db && !confirm)
                                    }
                                    loading={busy}
                                    onClick={save}
                                >
                                    {t("Save", "Сохранить", "Зберегти")}
                                </Button>
                            </Group>
                        )}
                    </Stack>
                )}
            </Accordion.Panel>
        </Accordion.Item>
    );
}
export function Services(props: Props) {
    const [open, set] = React.useState<string | null>(null);
    const close = React.useCallback(() => set(null), []);
    return (
        <>
            <Accordion value={open} onChange={set} variant="separated" className="serviceGroups">
                {kinds.map((kind) => (
                    <Provider
                        key={kind + props.uuid + props.path}
                        kind={kind}
                        open={open === kind}
                        close={close}
                        {...props}
                    />
                ))}
            </Accordion>
        </>
    );
}
