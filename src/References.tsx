import { Button, Group, Select, Stack, TextInput, Text } from "@mantine/core";
import * as React from "react";

import {
    emptyEntry,
    type Entry,
    parseList,
    reference,
    type ReferenceKey,
    referenceLabels,
} from "./ledger";
import { Pencil, X } from "lucide-react";
import { SortRow } from "./SortRow";
import { Tool, type Translate } from "./ui";
const names = Object.keys(referenceLabels).filter((key): key is ReferenceKey =>
    Object.hasOwn(referenceLabels, key),
);
export function References({
    entries,
    t,
    save,
    editing,
}: {
    entries: Entry[];
    t: Translate;
    save: (entry: Entry) => Promise<boolean>;
    editing: (editing: boolean) => void;
}) {
    const [draft, setDraft] = React.useState<(Entry & { name: ReferenceKey }) | null>(null);
    const [pending, setPending] = React.useState(false);
    const [text, setText] = React.useState("");
    const open = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => {
            const name = names.find((key) => key === event.currentTarget.value);
            if (!name) {
                return;
            }
            const row = entries.find((e) => e.kind === "reference" && e.name === name) ?? {
                ...emptyEntry("reference"),
                name,
            };
            setText(row.fields.join("\n"));
            setDraft({ ...row, name });
            editing(true);
        },
        [entries, editing],
    );
    const done = React.useCallback(() => {
        setDraft(null);
        editing(false);
    }, [editing]);
    const fields = React.useMemo(() => parseList(text), [text]);
    const chooseDefault = React.useCallback(
        (value: string | null) =>
            setDraft((old) => (old ? { ...old, defaultValue: value ?? "" } : null)),
        [],
    );
    const submit = React.useCallback(async () => {
        if (
            draft &&
            fields &&
            (await save({
                ...draft,
                fields,
                defaultValue: fields.includes(draft.defaultValue) ? draft.defaultValue : "",
            }))
        ) {
            done();
        }
    }, [draft, fields, save, done]);
    return (
        <Stack gap="lg">
            {draft ? (
                <>
                    <ValueList
                        pending={setPending}
                        t={t}
                        label={t(...referenceLabels[draft.name])}
                        value={text}
                        onChange={setText}
                        description={t(
                            "Saved records keep their original values.",
                            "Сохранённые записи сохранят прежние значения.",
                            "Збережені записи збережуть попередні значення.",
                        )}
                    />
                    {draft.name === "separators" && fields && fields.length > 0 && (
                        <Select
                            clearable
                            label={t(
                                "Default separator",
                                "Разделитель по умолчанию",
                                "Типовий роздільник",
                            )}
                            data={fields}
                            placeholder={fields[0]}
                            value={fields.includes(draft.defaultValue) ? draft.defaultValue : null}
                            onChange={chooseDefault}
                        />
                    )}
                    <Group justify="end">
                        <Button variant="default" onClick={done}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button onClick={submit} disabled={pending || !fields}>
                            {t("Save", "Сохранить", "Зберегти")}
                        </Button>
                    </Group>
                </>
            ) : (
                names.map((key) => (
                    <button className="record" key={key} value={key} onClick={open}>
                        <b>{t(...referenceLabels[key])}</b>
                        <strong>{reference(entries, key).length}</strong>
                    </button>
                ))
            )}
        </Stack>
    );
}

export function ValueList({
    label,
    value,
    onChange,
    t,
    description,
    error,
    pending,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    t: Translate;
    description: string;
    error?: string;
    pending: (value: boolean) => void;
}) {
    const [input, setInput] = React.useState("");
    const [target, edit] = React.useState<string | null>(null);
    React.useEffect(() => pending(!!input.trim() || target !== null), [input, target, pending]);
    const [invalid, fail] = React.useState(false);
    const rows = React.useMemo(
        () => (value ? value.split("\n").map((name, i) => ({ id: i + 1, name })) : []),
        [value],
    );
    const save = (next: typeof rows) => onChange(next.map((r) => r.name).join("\n"));
    const reset = () => {
        setInput("");
        edit(null);
        fail(false);
    };
    const apply = () => {
        const name = input.trim();
        const next =
            target === null
                ? [...rows, { name, id: rows.length + 1 }]
                : rows.map((r) => (r.name === target ? { ...r, name } : r));
        if (!name || !parseList(next.map((r) => r.name).join("\n"))) {
            fail(true);
            return;
        }
        save(next);
        reset();
    };
    return (
        <Stack gap="sm">
            <Group align="end" wrap="nowrap">
                <TextInput
                    flex={1}
                    label={label}
                    placeholder={t("Name", "Название", "Назва")}
                    value={input}
                    onChange={(e) => {
                        setInput(e.currentTarget.value);
                        fail(false);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            apply();
                        }
                    }}
                />
                <Button variant="default" onClick={apply}>
                    {target === null
                        ? t("Add", "Добавить", "Додати")
                        : t("Apply", "Применить", "Застосувати")}
                </Button>
                {target !== null && (
                    <Tool icon={X} label={t("Cancel", "Отмена", "Скасувати")} click={reset} />
                )}
            </Group>
            <Text size="sm">{description}</Text>
            {(invalid || error) && (
                <Text role="alert" c="red" size="sm">
                    {invalid
                        ? t(
                              "Use a unique name of 1–120 characters",
                              "Укажите уникальное название от 1 до 120 символов",
                              "Вкажіть унікальну назву від 1 до 120 символів",
                          )
                        : error}
                </Text>
            )}
            {rows.map(({ name }, i) => (
                <SortRow key={name} rows={rows} index={i} save={save} t={t}>
                    <Text flex={1} className="listValue">
                        {name}
                    </Text>
                    <Tool
                        icon={Pencil}
                        label={t("Edit", "Изменить", "Змінити") + " · " + name}
                        click={() => {
                            edit(name);
                            setInput(name);
                            fail(false);
                        }}
                    />
                    <Tool
                        icon={X}
                        label={t("Remove", "Удалить", "Видалити") + " · " + name}
                        click={() => {
                            if (target === name) reset();
                            save(rows.filter((r) => r.name !== name));
                        }}
                    />
                </SortRow>
            ))}
        </Stack>
    );
}
