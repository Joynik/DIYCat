import {
    Accordion,
    Autocomplete,
    Button,
    Group,
    Modal,
    Select,
    SimpleGrid,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { Grid3x3, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { emptyEntry, type Entry, reference } from "./ledger";
import {
    binMatch,
    dimensions,
    emptyOrganizer,
    layoutIssue,
    layoutRecord,
    type Organizer,
    resizeOrganizer,
} from "./organizers";
import { Tool, type Translate } from "./ui";

type GridProps = { cabinet: Organizer; index: number; t: Translate; select?: (i: number) => void };
function BinGrid({ cabinet, index, t, select }: GridProps) {
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => select?.(Number(e.currentTarget.value)),
        [select],
    );
    const label = t("Bin", "Ячейка", "Комірка");
    return (
        <SimpleGrid
            cols={cabinet.columns}
            spacing={cabinet.columns > 8 ? "xs" : "sm"}
            className="binGrid"
            aria-label={cabinet.name || label}
        >
            {cabinet.bins.map((code, i) => {
                const number = String(i + 1).padStart(2, "0");
                const title =
                    label + " " + number + " · " + (code || t("Unassigned", "Свободна", "Вільна"));
                return select ? (
                    <button
                        key={number}
                        type="button"
                        value={i}
                        onClick={choose}
                        aria-pressed={i === index}
                        aria-label={title}
                        title={title}
                        data-mapped={!!code}
                        data-on={i === index}
                    >
                        {number}
                    </button>
                ) : (
                    <span
                        key={number}
                        title={title}
                        aria-current={i === index ? "location" : undefined}
                        data-mapped={!!code}
                        data-on={i === index}
                    >
                        {number}
                    </span>
                );
            })}
        </SimpleGrid>
    );
}
export function BinLocation({
    entries,
    location,
    t,
    connected,
}: {
    entries: Entry[];
    location: string;
    t: Translate;
    connected: boolean;
}) {
    const match = binMatch(entries, location);
    if (!match) {
        return null;
    }
    const { cabinet, index, legacy } = match;
    return (
        <details className="binLocation" open={!legacy || !connected}>
            <summary>
                {t("Organizer", "Органайзер", "Органайзер")} {cabinet.name} · {location}
            </summary>
            <BinGrid cabinet={cabinet} index={index} t={t} />
        </details>
    );
}
type Props = {
    entries: Entry[];
    parts: Part[];
    save: (e: Entry) => Promise<boolean>;
    editing: (v: boolean) => void;
    disabled: boolean;
    t: Translate;
};
const noLayouts: Organizer[] = [];
const addIcon = <Plus size={16} />;
export function Organizers({ entries, parts, save, editing, disabled, t }: Props) {
    // Keep the revision and label the user saw while save replaces the live snapshot.
    const [pending, pick] = React.useState<{
        target: number;
        removing: boolean;
        record: Entry | undefined;
    } | null>(null);
    const record = pending ? pending.record : layoutRecord(entries);
    const layouts = record?.organizers ?? noLayouts;
    const target = pending?.target ?? null;
    const removing = pending?.removing;
    const [saving, setSaving] = React.useState(false);
    const close = React.useCallback(() => {
        pick(null);
        editing(false);
    }, [editing]);
    const start = React.useCallback(
        (i: number, remove: boolean) => {
            pick({ target: i, removing: remove, record });
            editing(true);
        },
        [editing, record],
    );
    const create = React.useCallback(() => start(layouts.length, false), [start, layouts.length]);
    const apply = React.useCallback(
        async (next: Organizer[]) => {
            if (saving) {
                return;
            }
            setSaving(true);
            const updated = {
                ...(record ?? emptyEntry("reference")),
                name: "organizers",
                organizers: next,
            };
            const ok = await save(updated).finally(() => setSaving(false));
            if (ok) {
                close();
            }
        },
        [saving, save, record, close],
    );
    const remove = React.useCallback(
        () => apply(layouts.filter((_, i) => i !== target)),
        [apply, layouts, target],
    );
    const title = t("Organizers", "Органайзеры", "Органайзери");
    return (
        <Accordion variant="separated" className="referenceGroups">
            <Accordion.Item value="organizers">
                <Accordion.Control icon={organizerIcon}>
                    <span className="listHeading">
                        <b>{title}</b>
                        <small>
                            {layouts
                                .slice(0, 3)
                                .map((o) => o.name)
                                .join(" · ")}
                        </small>
                        <b>{layouts.length}</b>
                    </span>
                </Accordion.Control>
                <Accordion.Panel>
                    <Stack pt="sm">
                        <Group>
                            <Button
                                variant="default"
                                leftSection={addIcon}
                                disabled={disabled || layouts.length >= 64}
                                onClick={create}
                            >
                                {t("Add organizer", "Добавить органайзер", "Додати органайзер")}
                            </Button>
                        </Group>
                        <Text size="sm">
                            {t(
                                "Map bins to locations. Layout changes leave cards intact.",
                                "Укажите места хранения в ячейках. Схема не меняет карточки.",
                                "Укажіть місця зберігання в комірках. Схема не змінює картки.",
                            )}
                        </Text>
                        {layouts.map((o, i) => (
                            <LayoutRow
                                key={o.name}
                                cabinet={o}
                                index={i}
                                t={t}
                                start={start}
                                disabled={disabled}
                            />
                        ))}
                    </Stack>
                    {target !== null && (
                        <Modal
                            opened
                            centered
                            size="lg"
                            title={
                                removing
                                    ? t(
                                          "Remove organizer?",
                                          "Удалить органайзер?",
                                          "Видалити органайзер?",
                                      )
                                    : t("Organizer", "Органайзер", "Органайзер")
                            }
                            onClose={close}
                            closeOnClickOutside={false}
                            closeOnEscape={!saving}
                            withCloseButton={!saving}
                        >
                            {removing ? (
                                <Stack>
                                    <b>{layouts[target].name}</b>
                                    <Text>
                                        {t(
                                            "This removes the layout. Components keep their storage locations.",
                                            "Удалится только схема. Места хранения компонентов сохранятся.",
                                            "Буде видалено лише схему. Місця зберігання компонентів збережуться.",
                                        )}
                                    </Text>
                                    <Group justify="end">
                                        <Button
                                            data-autofocus
                                            variant="default"
                                            disabled={saving}
                                            onClick={close}
                                        >
                                            {t("Cancel", "Отмена", "Скасувати")}
                                        </Button>
                                        <Button color="red" loading={saving} onClick={remove}>
                                            {t("Remove", "Удалить", "Видалити")}
                                        </Button>
                                    </Group>
                                </Stack>
                            ) : (
                                <LayoutEditor
                                    target={target}
                                    layouts={layouts}
                                    entries={entries}
                                    parts={parts}
                                    apply={apply}
                                    saving={saving}
                                    close={close}
                                    t={t}
                                />
                            )}
                        </Modal>
                    )}
                </Accordion.Panel>
            </Accordion.Item>
        </Accordion>
    );
}
const organizerIcon = <Grid3x3 size={18} />;
function LayoutRow({
    cabinet,
    index,
    start,
    disabled,
    t,
}: {
    cabinet: Organizer;
    index: number;
    start: (i: number, remove: boolean) => void;
    disabled: boolean;
    t: Translate;
}) {
    const edit = React.useCallback(() => start(index, false), [start, index]);
    const remove = React.useCallback(() => start(index, true), [start, index]);
    return (
        <Group wrap="nowrap">
            <b className="listValue spacer">{cabinet.name}</b>
            <Text size="sm">
                {cabinet.rows} × {cabinet.columns} · {cabinet.bins.filter(Boolean).length}/
                {cabinet.bins.length}
            </Text>
            <Tool
                label={t("Edit", "Изменить", "Змінити") + " · " + cabinet.name}
                icon={Pencil}
                click={edit}
                disabled={disabled}
            />
            <Tool
                label={t("Remove", "Удалить", "Видалити") + " · " + cabinet.name}
                icon={Trash2}
                click={remove}
                disabled={disabled}
            />
        </Group>
    );
}

function LayoutEditor({
    target,
    layouts,
    entries,
    parts,
    apply,
    close,
    saving,
    t,
}: Pick<Props, "entries" | "parts" | "t"> & {
    target: number;
    layouts: Organizer[];
    apply: (v: Organizer[]) => Promise<void>;
    close: () => void;
    saving: boolean;
}) {
    const [draft, set] = React.useState(() => layouts[target] ?? emptyOrganizer());
    const [index, select] = React.useState(0);
    const [blocked, block] = React.useState(false);
    const [attempted, attempt] = React.useState(false);
    const resize = React.useCallback(
        (rows: number, columns: number) => {
            const next = resizeOrganizer(draft, rows, columns);
            block(!next);
            if (next) {
                set(next);
                const r = Math.min(Math.floor(index / draft.columns), rows - 1),
                    c = Math.min(index % draft.columns, columns - 1);
                select(r * columns + c);
            }
        },
        [draft, index],
    );
    const rows = React.useCallback(
        (n: string | null) => resize(Number(n), draft.columns),
        [draft.columns, resize],
    );
    const cols = React.useCallback(
        (n: string | null) => resize(draft.rows, Number(n)),
        [draft.rows, resize],
    );
    const rename = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => set({ ...draft, name: e.currentTarget.value }),
        [draft],
    );
    const change = React.useCallback(
        (code: string) => {
            block(false);
            set({ ...draft, bins: draft.bins.map((v, i) => (i === index ? code : v)) });
        },
        [draft, index],
    );
    const options = React.useMemo(
        () =>
            Array.from(
                new Set(
                    [...reference(entries, "locations"), ...parts.map((p) => p.location)].filter(
                        Boolean,
                    ),
                ),
            ),
        [entries, parts],
    );
    const layout = React.useMemo(() => {
        const next = [...layouts];
        next[target] = { ...draft, name: draft.name.trim(), bins: draft.bins.map((v) => v.trim()) };
        return next;
    }, [draft, layouts, target]);
    const issue = layoutIssue(layout);
    const submit = React.useCallback(() => {
        attempt(true);
        if (!issue) {
            void apply(layout);
        }
    }, [layout, apply, issue]);
    const mapped = draft.bins.filter((v) => v.trim()).length;
    return (
        <Stack>
            <TextInput
                data-autofocus
                label={t("Name", "Название", "Назва")}
                maxLength={120}
                value={draft.name}
                onChange={rename}
                error={
                    issue === "name" && (attempted || !!draft.name)
                        ? t(
                              "Enter a unique name",
                              "Укажите уникальное название",
                              "Вкажіть унікальну назву",
                          )
                        : undefined
                }
            />
            <SimpleGrid cols={2}>
                <Select
                    label={t("Rows", "Ряды", "Ряди")}
                    data={dimensions}
                    value={String(draft.rows)}
                    onChange={rows}
                    allowDeselect={false}
                />
                <Select
                    label={t("Columns", "Столбцы", "Стовпці")}
                    data={dimensions}
                    value={String(draft.columns)}
                    onChange={cols}
                    allowDeselect={false}
                />
            </SimpleGrid>
            {blocked && (
                <Text role="alert" c="red" size="sm">
                    {t(
                        "Clear the occupied edge bins before shrinking.",
                        "Сначала освободите ячейки в убираемых рядах или столбцах.",
                        "Спочатку звільніть комірки у вилучених рядах або стовпцях.",
                    )}
                </Text>
            )}
            <Group justify="space-between">
                <b>{t("Select a bin", "Выберите ячейку", "Виберіть комірку")}</b>
                <Text size="sm">
                    {t("Mapped", "Назначено", "Призначено")} · {mapped}/{draft.bins.length}
                </Text>
            </Group>
            <BinGrid cabinet={draft} index={index} select={select} t={t} />
            <Autocomplete
                key={index}
                label={
                    t("Storage location", "Место хранения", "Місце зберігання") +
                    " · " +
                    String(index + 1).padStart(2, "0")
                }
                placeholder={t(
                    "Choose or type a location",
                    "Выберите или введите место",
                    "Виберіть або введіть місце",
                )}
                data={options}
                limit={40}
                maxLength={120}
                clearable
                value={draft.bins[index]}
                onChange={change}
                error={
                    issue === "location"
                        ? t(
                              "Each location can belong to only one bin.",
                              "Место хранения можно назначить только одной ячейке.",
                              "Місце зберігання можна призначити лише одній комірці.",
                          )
                        : undefined
                }
            />
            <Group justify="end">
                <Button variant="default" disabled={saving} onClick={close}>
                    {t("Cancel", "Отмена", "Скасувати")}
                </Button>
                <Button loading={saving} onClick={submit}>
                    {t("Save", "Сохранить", "Зберегти")}
                </Button>
            </Group>
        </Stack>
    );
}
