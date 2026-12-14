import { Button, Group, ScrollArea, Select, Stack, Textarea } from "@mantine/core";
import * as React from "react";

import {
    emptyEntry,
    type Entry,
    parseList,
    reference,
    type ReferenceKey,
    referenceLabels,
} from "./ledger";
import type { Translate } from "./ui";
const names = Object.keys(referenceLabels).filter((key): key is ReferenceKey =>
    Object.hasOwn(referenceLabels, key),
);
export function References({
    entries,
    t,
    save,
    editing,
    title,
}: {
    entries: Entry[];
    t: Translate;
    save: (entry: Entry) => Promise<boolean>;
    editing: (editing: boolean) => void;
    title: string;
}) {
    const [draft, setDraft] = React.useState<(Entry & { name: ReferenceKey }) | null>(null);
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
    const update = React.useCallback(
        (event: React.ChangeEvent<HTMLTextAreaElement>) => setText(event.currentTarget.value),
        [],
    );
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
        <ScrollArea className="catalogScroll">
            <main className="workspace">
                <Stack gap="lg">
                    <h1>{title}</h1>
                    {draft ? (
                        <>
                            <Textarea
                                rows={14}
                                label={t(...referenceLabels[draft.name])}
                                description={t(
                                    "One name per line in display order. Changes leave saved records intact.",
                                    "По одному названию в строке в порядке показа. Сохранённые записи не изменятся.",
                                    "По одній назві в рядку в порядку показу. Збережені записи не зміняться.",
                                )}
                                value={text}
                                onChange={update}
                                error={
                                    fields
                                        ? undefined
                                        : t(
                                              "Use unique names up to 120 characters",
                                              "Укажите уникальные названия до 120 символов",
                                              "Укажіть унікальні назви до 120 символів",
                                          )
                                }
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
                                    value={
                                        fields.includes(draft.defaultValue)
                                            ? draft.defaultValue
                                            : null
                                    }
                                    onChange={chooseDefault}
                                />
                            )}
                            <Group justify="end">
                                <Button variant="default" onClick={done}>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button onClick={submit} disabled={!fields}>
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
            </main>
        </ScrollArea>
    );
}
