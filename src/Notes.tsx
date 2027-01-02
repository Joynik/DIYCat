import {
    ActionIcon,
    Button,
    Group,
    Menu,
    ScrollArea,
    Stack,
    Textarea,
    TextInput,
} from "@mantine/core";
import {
    ArrowUpDown,
    Ellipsis,
    Folder,
    Pencil,
    Pin,
    PinOff,
    Plus,
    Search,
    Trash2,
} from "lucide-react";
import * as React from "react";

import { EmptyPage } from "./EmptyPage";
import { emptyEntry, type Entry } from "./ledger";
import { SortRow } from "./SortRow";
import type { WorkspaceProps } from "./Workspace";

const trashIcon = <Trash2 size={16} />;
const pinIcon = <Pin size={16} />;
const unpinIcon = <PinOff size={16} />;
const searchIcon = <Search size={16} />;
const sortIcon = <ArrowUpDown size={16} />;
const addIcon = <Plus size={16} />;
const editIcon = <Pencil size={16} />;
type Props = Pick<
    WorkspaceProps,
    "t" | "editing" | "saveNotes" | "prefs" | "pref" | "reorderNotes" | "askRemoval"
> & {
    scope: string;
    rows: Entry[];
    entries?: Entry[];
};
export function Notes({
    scope,
    entries,
    prefs,
    pref,
    rows,
    t,
    editing,
    saveNotes,
    reorderNotes,
    askRemoval,
}: Props) {
    const [selected, select] = React.useState<number | null>(null);
    const [drafts, set] = React.useState<Entry[] | null>(null);
    const [sorting, sort] = React.useState(false);
    const toggleSort = React.useCallback(() => sort((old) => !old), []);
    const [saving, wait] = React.useState(false);
    const [query, search] = React.useState("");
    const queryNotes = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => search(e.currentTarget.value),
        [],
    );
    const list = drafts ?? rows;
    const pinned = React.useMemo(() => new Set(prefs.pinned[scope] ?? []), [prefs.pinned, scope]);
    const filtered =
        sorting || drafts || !query.trim()
            ? list
            : list.filter((row) =>
                  (row.name + " " + row.notes).toLowerCase().includes(query.trim().toLowerCase()),
              );
    const shown = sorting
        ? filtered
        : filtered
              .filter((row) => pinned.has(row.id))
              .concat(filtered.filter((row) => !pinned.has(row.id)));
    const current = shown.find((e) => e.id === selected) ?? shown[0] ?? list[0];
    const clearSearch = React.useCallback(() => search(""), []);
    const linked = entries?.find((e) => e.kind === "project" && e.id === current?.project);
    const togglePin = React.useCallback(() => {
        const next = new Set(pinned);
        if (next.has(current.id)) {
            next.delete(current.id);
        } else {
            next.add(current.id);
        }
        pref({
            pinned: {
                ...prefs.pinned,
                [scope]: rows.filter((row) => next.has(row.id)).map((row) => row.id),
            },
        });
    }, [current, pinned, pref, prefs.pinned, rows, scope]);
    const choose = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => select(Number(event.currentTarget.value)),
        [],
    );
    const edit = React.useCallback(() => {
        select(current.id);
        set(rows);
        editing(true);
    }, [current, editing, rows]);
    const add = React.useCallback(() => {
        const id = list.reduce((n, row) => Math.min(n, row.id - 1), -1);
        search("");
        sort(false);
        set([{ ...emptyEntry("note"), id }, ...list]);
        select(id);
        editing(true);
    }, [list, editing]);
    const cancel = React.useCallback(() => {
        set(null);
        editing(false);
    }, [editing]);
    const change = React.useCallback(
        (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            const { name, value } = event.currentTarget;
            set(
                (old) =>
                    old?.map((row) => (row.id === current.id ? { ...row, [name]: value } : row)) ??
                    null,
            );
        },
        [current],
    );
    const discard = React.useCallback(() => {
        const next = list.filter((row) => row.id !== current.id);
        if (next.length) {
            set(next);
        } else {
            cancel();
        }
    }, [list, current, cancel]);
    const original = React.useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
    const changes = React.useMemo(
        () =>
            drafts?.filter((row) => {
                const before = original.get(row.id);
                return !before || before.name !== row.name || before.notes !== row.notes;
            }) ?? [],
        [original, drafts],
    );
    const valid = changes.length > 0 && changes.every((row) => row.name.trim());
    const save = React.useCallback(async () => {
        if (!current || !valid) {
            return;
        }
        wait(true);
        const updates: Entry[] = [];
        for (let i = changes.length - 1; i >= 0; i--) {
            const row = changes[i];
            updates.push(row.id < 0 ? { ...row, id: -1 } : row);
        }
        const ok = await saveNotes(updates).finally(() => wait(false));
        if (ok) {
            if (current.id < 0) {
                select(null);
            }
            cancel();
        }
    }, [changes, current, valid, saveNotes, cancel]);
    const remove = React.useCallback(() => askRemoval(current), [askRemoval, current]);
    const newTitle = t("New note", "Новая заметка", "Нова нотатка");
    const title = t("Notes", "Заметки", "Нотатки");
    if (!current) {
        return <EmptyPage title={title} page={6} action={add} t={t} />;
    }
    return (
        <main className="workspace notebook">
            <Group justify="space-between">
                <h1>{title}</h1>
                <Group>
                    {!drafts && rows.length > 1 && (
                        <Button
                            variant="default"
                            leftSection={sortIcon}
                            aria-pressed={sorting}
                            onClick={toggleSort}
                        >
                            {sorting
                                ? t("Done", "Готово", "Готово")
                                : t("Reorder", "Изменить порядок", "Змінити порядок")}
                        </Button>
                    )}
                    <Button
                        variant={drafts ? "default" : "filled"}
                        leftSection={addIcon}
                        disabled={saving}
                        onClick={add}
                    >
                        {newTitle}
                    </Button>
                </Group>
            </Group>
            <div className="noteSplit">
                <ScrollArea className="noteIndex" type="auto" scrollbarSize={6}>
                    {!sorting && !drafts && (
                        <TextInput
                            mb="sm"
                            leftSection={searchIcon}
                            placeholder={t("Search notes", "Поиск по заметкам", "Пошук у нотатках")}
                            value={query}
                            onChange={queryNotes}
                        />
                    )}
                    {!shown.length && (
                        <Stack align="center" mt="xl">
                            <small>
                                {t("No matches", "Ничего не найдено", "Нічого не знайдено")}
                            </small>
                            <Button variant="default" onClick={clearSearch}>
                                {t("Reset search", "Сбросить поиск", "Скинути пошук")}
                            </Button>
                        </Stack>
                    )}
                    {sorting && <b>{t("Note order", "Порядок заметок", "Порядок нотаток")}</b>}
                    {shown.map((row, index) => {
                        const button = (
                            <button
                                className="noteTitle"
                                key={row.id}
                                value={row.id}
                                aria-pressed={row.id === current.id}
                                title={row.name}
                                disabled={saving}
                                onClick={choose}
                            >
                                {!sorting && row.updatedAt && (
                                    <time>
                                        {new Date(row.updatedAt * 1000).toLocaleDateString(
                                            undefined,
                                            { day: "numeric", month: "short" },
                                        )}
                                    </time>
                                )}
                                {row.name.trim() || newTitle}
                                {!sorting && <small>{row.notes.trim().slice(0, 110) || "—"}</small>}
                            </button>
                        );
                        const heading =
                            !sorting &&
                            row.id >= 0 &&
                            (!index ||
                                shown[index - 1].id < 0 ||
                                pinned.has(shown[index - 1].id) !== pinned.has(row.id));
                        return drafts || !sorting || list.length < 2 ? (
                            <React.Fragment key={row.id}>
                                {heading && (
                                    <b className="noteGroup">
                                        {pinned.has(row.id) ? (
                                            <>
                                                <Pin size={15} />
                                                {t("Pinned", "Закреплённые", "Закріплені")}
                                            </>
                                        ) : (
                                            t("Other notes", "Остальные", "Інші")
                                        )}
                                    </b>
                                )}
                                {button}
                            </React.Fragment>
                        ) : (
                            <SortRow
                                key={row.id}
                                rows={rows}
                                index={index}
                                save={reorderNotes}
                                t={t}
                            >
                                {button}
                            </SortRow>
                        );
                    })}
                </ScrollArea>
                <ScrollArea className="notePage" hidden={!shown.length} offsetScrollbars>
                    {drafts ? (
                        <Stack>
                            <Group justify="end">
                                <h2 className="spacer">{t("Note", "Заметка", "Нотатка")}</h2>
                                {current.id < 0 && changes.length > 1 && (
                                    <Button variant="default" disabled={saving} onClick={discard}>
                                        {t(
                                            "Discard new note",
                                            "Убрать новую заметку",
                                            "Прибрати нову нотатку",
                                        )}
                                    </Button>
                                )}
                                <Button variant="default" disabled={saving} onClick={cancel}>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button disabled={!valid || saving} loading={saving} onClick={save}>
                                    {changes.length > 1
                                        ? t("Save all", "Сохранить все", "Зберегти всі")
                                        : t("Save", "Сохранить", "Зберегти")}
                                </Button>
                            </Group>
                            <TextInput
                                required
                                disabled={saving}
                                label={t("Name", "Название", "Назва")}
                                placeholder={t("Note title", "Название заметки", "Назва нотатки")}
                                name="name"
                                value={current.name}
                                onChange={change}
                            />
                            <Textarea
                                rows={14}
                                autosize
                                minRows={12}
                                disabled={saving}
                                label={t("Note text", "Текст заметки", "Текст нотатки")}
                                placeholder={t(
                                    "Write a note…",
                                    "Например, как подключить датчик к ESP32…",
                                    "Наприклад, як підключити датчик до ESP32…",
                                )}
                                name="notes"
                                value={current.notes}
                                onChange={change}
                            />
                        </Stack>
                    ) : (
                        <Stack gap="lg">
                            <Group justify="space-between">
                                <small className="noteProject">
                                    <Folder size={18} />
                                    {linked?.name || t("No project", "Без проекта", "Без проєкту")}
                                </small>
                                <Group>
                                    <Button variant="default" leftSection={editIcon} onClick={edit}>
                                        {t("Edit", "Изменить", "Змінити")}
                                    </Button>
                                    <Menu position="bottom-end" width={210}>
                                        <Menu.Target>
                                            <ActionIcon
                                                variant="default"
                                                aria-label={t(
                                                    "Note actions",
                                                    "Действия с заметкой",
                                                    "Дії з нотаткою",
                                                )}
                                            >
                                                <Ellipsis size={18} />
                                            </ActionIcon>
                                        </Menu.Target>
                                        <Menu.Dropdown>
                                            {!sorting && (
                                                <Menu.Item
                                                    onClick={togglePin}
                                                    leftSection={
                                                        pinned.has(current.id) ? unpinIcon : pinIcon
                                                    }
                                                >
                                                    {pinned.has(current.id)
                                                        ? t("Unpin", "Открепить", "Відкріпити")
                                                        : t("Pin", "Закрепить", "Закріпити")}
                                                </Menu.Item>
                                            )}
                                            <Menu.Item
                                                color="red"
                                                leftSection={trashIcon}
                                                onClick={remove}
                                            >
                                                {t(
                                                    "Delete note",
                                                    "Удалить заметку",
                                                    "Видалити нотатку",
                                                )}
                                            </Menu.Item>
                                        </Menu.Dropdown>
                                    </Menu>
                                </Group>
                            </Group>
                            <header className="noteHeader">
                                <h1>{current.name}</h1>
                                <small>
                                    {current.updatedAt
                                        ? new Date(current.updatedAt * 1000).toLocaleString()
                                        : current.date}
                                </small>
                            </header>
                            <p className="detailContent">{current.notes}</p>
                        </Stack>
                    )}
                </ScrollArea>
            </div>
        </main>
    );
}
