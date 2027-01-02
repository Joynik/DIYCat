import { Accordion, Button, Group, Select, Stack, Text, TextInput } from "@mantine/core";
import {
    Cable,
    Factory,
    Folder,
    Hash,
    Layers,
    MapPin,
    Microchip,
    MoveHorizontal,
    Plus,
    Ruler,
    ShoppingCart,
    Store,
    Trash2,
    Truck,
} from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import {
    applyMovement,
    emptyEntry,
    type Entry,
    parseList,
    reference,
    type ReferenceKey,
    referenceLabels,
    type StatusKind,
    statusOptions,
} from "./ledger";
import { SortRow } from "./SortRow";
import { StageEditor, stageName } from "./Stage";
import { Tool, type Translate } from "./ui";

const addIcon = <Plus size={16} />;
const icons = {
    units: Ruler,
    signs: Hash,
    separators: MoveHorizontal,
    makers: Factory,
    ports: Cable,
    locations: MapPin,
    stores: Store,
    carriers: Truck,
    groups: Layers,
    components: Microchip,
    projects: Folder,
    purchases: ShoppingCart,
};
const iconNodes = Object.fromEntries(
    Object.entries(icons).map(([key, Icon]) => [key, <Icon key={key} size={18} />]),
);
const names = Object.keys(referenceLabels).filter((key): key is ReferenceKey =>
    Object.hasOwn(referenceLabels, key),
);
const kinds: StatusKind[] = ["components", "projects", "purchases"];
type Key = ReferenceKey | StatusKind;
type Options = {
    entries: Entry[];
    parts: Part[];
    t: Translate;
    save: (entry: Entry) => Promise<boolean>;
    editing: (value: boolean) => void;
};
function isStatus(name: Key): name is StatusKind {
    return !Object.hasOwn(referenceLabels, name);
}
function title(name: Key, t: Translate) {
    switch (name) {
        case "components":
            return t("Components", "Компоненты", "Компоненти");
        case "projects":
            return t("Projects", "Проекты", "Проєкти");
        case "purchases":
            return t("Purchases", "Закупки", "Закупівлі");
        default:
            return t(...referenceLabels[name]);
    }
}
export function References({
    statuses = false,
    editing,
    ...options
}: Options & { statuses?: boolean }) {
    const [opened, expand] = React.useState<string[]>([]);
    const [dirty, setDirty] = React.useState<Set<Key>>(new Set());
    const change = React.useCallback((name: Key, active: boolean) => {
        setDirty((old) => {
            if (old.has(name) === active) {
                return old;
            }
            const next = new Set(old);
            if (active) {
                next.add(name);
            } else {
                next.delete(name);
            }
            return next;
        });
    }, []);
    const pending = dirty.size > 0;
    React.useEffect(() => editing(pending), [editing, pending]);
    const { entries, t } = options;
    return (
        <Accordion
            multiple
            variant="separated"
            className="referenceGroups"
            keepMounted
            keepMountedMode="display-none"
            value={opened}
            onChange={expand}
        >
            {(statuses ? kinds : names).map((name) => {
                const fields = isStatus(name)
                    ? statusOptions(entries, name)
                    : reference(entries, name);
                const labels = name === "purchases" ? [...fields, "received"] : fields;
                return (
                    <Accordion.Item key={name} value={name}>
                        <Accordion.Control icon={iconNodes[name]}>
                            <span className="listHeading">
                                <b>{title(name, t)}</b>
                                <small data-dirty={dirty.has(name)}>
                                    {dirty.has(name)
                                        ? t("Unsaved changes", "Есть изменения", "Є зміни")
                                        : labels
                                              .slice(0, 3)
                                              .map((v) =>
                                                  isStatus(name)
                                                      ? stageName(entries, name, v, t)
                                                      : v,
                                              )
                                              .join(" · ")}
                                </small>
                                <b>{labels.length}</b>
                            </span>
                        </Accordion.Control>
                        <Accordion.Panel>
                            {(opened.includes(name) || dirty.has(name)) && (
                                <ListEditor
                                    {...options}
                                    name={name}
                                    fields={fields}
                                    change={change}
                                />
                            )}
                        </Accordion.Panel>
                    </Accordion.Item>
                );
            })}
        </Accordion>
    );
}
type Value = { id: number; name: string };
function ListEditor({
    entries,
    parts,
    t,
    save,
    name,
    fields,
    change,
}: Omit<Options, "editing"> & {
    name: Key;
    fields: string[];
    change: (key: Key, active: boolean) => void;
}) {
    const source = entries.find((e) => e.kind === "reference" && e.name === name);
    const [draft, setDraft] = React.useState<{ record: Entry; rows: Value[] } | null>(null);
    const [busy, setBusy] = React.useState(false);
    const record = React.useMemo(
        () => draft?.record ?? source ?? { ...emptyEntry("reference"), name },
        [draft, source, name],
    );
    const rows = React.useMemo(
        () => draft?.rows ?? fields.map((value, id) => ({ id, name: value })),
        [fields, draft],
    );
    const status = isStatus(name);
    const update = React.useCallback(
        (values: Value[], patch: Partial<Entry> = {}) => {
            setDraft({ rows: values, record: { ...record, ...patch } });
            change(name, true);
        },
        [record, change, name],
    );
    const patch = React.useCallback(
        (changes: Partial<Entry>) => update(rows, changes),
        [update, rows],
    );
    const reset = React.useCallback(() => {
        setDraft(null);
        change(name, false);
    }, [change, name]);
    const add = React.useCallback(
        () => update([...rows, { id: rows.reduce((n, v) => Math.max(n, v.id + 1), 0), name: "" }]),
        [rows, update],
    );
    const rename = React.useCallback(
        (event: React.ChangeEvent<HTMLInputElement>) => {
            const { value, name: key } = event.currentTarget;
            update(rows.map((row) => (row.id === Number(key) ? { ...row, name: value } : row)));
        },
        [rows, update],
    );
    const choose = React.useCallback(
        (value: string | null) => patch({ defaultValue: value ?? "" }),
        [patch],
    );
    const remove = React.useMemo(
        () => rows.map((v) => () => update(rows.filter((row) => row.id !== v.id))),
        [rows, update],
    );
    const preview = React.useMemo(() => {
        const values = parseList(rows.map((v) => v.name).join("\n"));
        const invalid =
            !values ||
            values.length !== rows.length ||
            (status && !values.length) ||
            (name === "purchases" &&
                values.some((v) => ["received", "получено", "отримано"].includes(v.toLowerCase())));
        const valid = invalid ? [] : values;
        const next = {
            ...record,
            fields: valid,
            defaultValue: valid.includes(record.defaultValue) ? record.defaultValue : "",
            labels: Object.fromEntries(
                Object.entries(record.labels)
                    .filter(([, v]) => v.trim())
                    .map(([key, v]) => [key, v.trim()]),
            ),
            receipts: record.receipts.filter((v) => valid.includes(v)),
        };
        return { invalid, valid, next };
    }, [rows, status, name, record]);
    const { invalid, valid, next } = preview;
    const after =
        draft && !invalid && name === "purchases"
            ? applyMovement(parts, undefined, next, entries)
            : parts;
    const changes =
        after === parts
            ? []
            : after.flatMap((p, i) =>
                  p.stock !== parts[i].stock
                      ? [{ id: p.id, name: p.name, stock: p.stock, before: parts[i].stock }]
                      : [],
              );
    const submit = React.useCallback(async () => {
        setBusy(true);
        const ok = await save(next).finally(() => setBusy(false));
        if (ok) {
            reset();
        }
    }, [next, save, reset]);
    return (
        <fieldset disabled={busy} className="listEditor">
            <Stack gap="xs">
                <Text size="sm">
                    {name === "purchases"
                        ? t(
                              "Receipt settings also affect existing orders.",
                              "Изменения влияют и на старые закупки.",
                              "Зміни впливають і на попередні закупівлі.",
                          )
                        : status
                          ? t(
                                "Clear the default to use the first.",
                                "Без явного выбора используется первый.",
                                "Без явного вибору використовується перший.",
                            )
                          : t(
                                "Saved records keep their original values.",
                                "Сохранённые записи сохранят прежние значения.",
                                "Збережені записи збережуть попередні значення.",
                            )}
                </Text>
                {rows.map((v, i) => {
                    const input = (
                        <TextInput
                            flex={1}
                            label={status ? t("Code", "Код", "Код") : undefined}
                            aria-label={title(name, t) + " · " + (i + 1)}
                            name={String(v.id)}
                            value={v.name}
                            onChange={rename}
                            placeholder={
                                status ? t("Code", "Код", "Код") : t("Name", "Название", "Назва")
                            }
                        />
                    );
                    return (
                        <SortRow scope={name} key={v.id} rows={rows} index={i} save={update} t={t}>
                            {status ? (
                                <StageEditor
                                    value={v.name.trim()}
                                    draft={record}
                                    change={patch}
                                    t={t}
                                >
                                    {input}
                                </StageEditor>
                            ) : (
                                input
                            )}
                            <Tool
                                icon={Trash2}
                                label={t("Remove", "Удалить", "Видалити") + " · " + v.name}
                                click={remove[i]}
                            />
                        </SortRow>
                    );
                })}
                {name === "purchases" && (
                    <StageEditor value="received" draft={record} change={patch} t={t}>
                        <TextInput
                            flex={1}
                            label={t("Code", "Код", "Код")}
                            value="received"
                            readOnly
                        />
                    </StageEditor>
                )}
                {invalid && (
                    <Text role="alert" c="red" size="sm">
                        {t(
                            "Use unique names of 1–120 characters.",
                            "Укажите уникальные названия от 1 до 120 символов.",
                            "Вкажіть унікальні назви від 1 до 120 символів.",
                        )}
                    </Text>
                )}
                {(name === "separators" || status) && valid.length > 0 && (
                    <Select
                        clearable
                        label={
                            status
                                ? t("Default status", "Статус по умолчанию", "Типовий статус")
                                : t(
                                      "Default separator",
                                      "Разделитель по умолчанию",
                                      "Роздільник за замовчуванням",
                                  )
                        }
                        data={valid}
                        placeholder={valid[0]}
                        value={next.defaultValue || null}
                        onChange={choose}
                    />
                )}
                {changes.length > 0 && (
                    <>
                        <b>{t("Stock changes", "Изменения остатков", "Зміни залишків")}</b>
                        {changes.map((p) => (
                            <small key={p.id}>
                                {p.name} · {p.before} → {p.stock}
                            </small>
                        ))}
                    </>
                )}
                <Group justify="space-between">
                    <Button variant="default" leftSection={addIcon} onClick={add}>
                        {t("Add", "Добавить", "Додати")}
                    </Button>
                    <Group>
                        <Button variant="default" disabled={!draft} onClick={reset}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button loading={busy} onClick={submit} disabled={!draft || invalid}>
                            {t("Save", "Сохранить", "Зберегти")}
                        </Button>
                    </Group>
                </Group>
            </Stack>
        </fieldset>
    );
}
