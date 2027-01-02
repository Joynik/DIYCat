import { Button, Group, Modal, Select, Stack, TextInput } from "@mantine/core";
import * as React from "react";

import type { Part } from "./catalog";
import type { Entry } from "./ledger";
import type { Translate } from "./ui";

const none: string[] = [];
const lists = ["groups", "stores", "carriers", "projects", "purchases", "components"];
function matches(row: Entry, key: string, from: string) {
    switch (key) {
        case "projects":
            return row.kind === "project" && row.status === from;
        case "groups":
            return row.kind === "project" && row.group === from;
        case "purchases":
            return row.kind === "purchase" && row.status === from;
        case "stores":
            return row.kind === "purchase" && row.group === from;
        case "carriers":
            return row.kind === "purchase" && row.lines.some((l) => l.delivery === from);
        default:
            return false;
    }
}
export function LinkedRename({
    parts,
    entries,
    t,
    save,
    editing,
    disabled,
    statuses,
}: {
    parts: Part[];
    entries: Entry[];
    t: Translate;
    save: (e: Entry) => Promise<boolean>;
    editing: (value: boolean) => void;
    disabled: boolean;
    statuses: boolean;
}) {
    const [opened, show] = React.useState(false);
    const [key, select] = React.useState<string | null>(null);
    const [from, pick] = React.useState<string | null>(null);
    const [text, change] = React.useState("");
    const [busy, wait] = React.useState(false);
    const to = text.trim();
    const options = React.useMemo(() => {
        const labels = [
            t("Groups", "Группы", "Групи"),
            t("Stores", "Магазины", "Магазини"),
            t("Carriers", "Перевозчики", "Перевізники"),
            t("Projects", "Проекты", "Проєкти"),
            t("Purchases", "Закупки", "Закупівлі"),
            t("Components", "Компоненты", "Компоненти"),
        ];
        return entries
            .filter(
                (row) =>
                    row.kind === "reference" &&
                    row.fields.length > 0 &&
                    lists.includes(row.name) &&
                    lists.indexOf(row.name) >= 3 === statuses,
            )
            .map((row) => ({ value: row.name, label: labels[lists.indexOf(row.name)] }));
    }, [entries, statuses, t]);
    const row = entries.find((e) => e.kind === "reference" && e.name === key);
    const open = React.useCallback(() => {
        show(true);
        editing(true);
    }, [editing]);
    const reset = React.useCallback((name: string | null) => {
        select(name);
        pick(null);
        change("");
    }, []);
    const close = React.useCallback(() => {
        show(false);
        editing(false);
        reset(null);
    }, [editing, reset]);
    const input = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => change(e.target.value),
        [],
    );
    const affected = React.useMemo(() => {
        if (!key || !from) {
            return [];
        }
        return key === "components"
            ? parts.filter((p) => p.status === from)
            : entries.filter((e) => matches(e, key, from));
    }, [parts, entries, from, key]);
    const displayOnly = key === "projects" && (from === "in_progress" || from === "planned");
    const submit = React.useCallback(async () => {
        if (!row || !from || !to || busy) {
            return;
        }
        wait(true);
        const ok = await save(
            displayOnly
                ? { ...row, labels: { ...row.labels, [from]: to } }
                : { ...row, fieldRenames: { [from]: to } },
        );
        wait(false);
        if (ok) {
            close();
        }
    }, [row, from, to, busy, save, close, displayOnly]);
    if (!options.length) {
        return null;
    }
    const title = t(
        "Rename in linked records",
        "Переименовать в связанных записях",
        "Перейменувати в пов’язаних записах",
    );
    const duplicate = row?.fields.some((v) => v !== from && v.toLowerCase() === to.toLowerCase());
    return (
        <Group>
            <Button variant="default" disabled={disabled} onClick={open}>
                {title}
            </Button>
            <Modal
                centered
                opened={opened}
                title={title}
                onClose={close}
                closeOnClickOutside={false}
                withCloseButton={!busy}
                closeOnEscape={!busy}
            >
                <Stack>
                    <Select
                        label={t("List", "Справочник", "Довідник")}
                        data={options}
                        value={key}
                        onChange={reset}
                    />
                    <Select
                        searchable
                        label={t("Current value", "Текущее значение", "Поточне значення")}
                        value={from}
                        data={row?.fields ?? none}
                        onChange={pick}
                    />
                    <TextInput
                        label={
                            displayOnly
                                ? t("Display name", "Название", "Назва")
                                : t("New value", "Новое значение", "Нове значення")
                        }
                        maxLength={120}
                        value={text}
                        onChange={input}
                        error={
                            duplicate
                                ? t("Already in use", "Уже используется", "Вже використовується")
                                : undefined
                        }
                    />
                    {from && (
                        <>
                            <b>
                                {from} → {to || "…"} ·{" "}
                                {t("Affected records", "Связанные записи", "Пов’язані записи")} ·{" "}
                                {affected.length}
                            </b>
                            <small>
                                {affected
                                    .slice(0, 5)
                                    .map((e) => e.name)
                                    .join(", ")}
                                {affected.length > 5 ? " …" : ""}
                            </small>
                            {displayOnly && (
                                <small>
                                    {t(
                                        "Only the display name changes. Overview uses this status code.",
                                        "Изменится только название. Обзор использует код этого статуса.",
                                        "Зміниться лише назва. Огляд використовує код цього статусу.",
                                    )}
                                </small>
                            )}
                            {statuses && !displayOnly && (
                                <small>
                                    {t(
                                        "Keep colors, labels, defaults and stock.",
                                        "Цвета, подписи, значения по умолчанию и остатки сохранятся.",
                                        "Кольори, підписи, типові значення та залишки збережуться.",
                                    )}
                                </small>
                            )}
                        </>
                    )}
                    <Group justify="end">
                        <Button variant="default" disabled={busy} onClick={close}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button
                            loading={busy}
                            onClick={submit}
                            disabled={!row || !from || !to || to === from || duplicate}
                        >
                            {t("Apply rename", "Переименовать", "Перейменувати")}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Group>
    );
}
