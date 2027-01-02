import {
    Autocomplete,
    Button,
    Group,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    Textarea,
    TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import * as React from "react";

import type { Attachment, GalleryChange } from "./cardAssets";
import { Documents } from "./Documents";
import { EntryLines } from "./EntryLines";
import { Gallery } from "./Gallery";
import { InheritedFields } from "./InheritedFields";
import {
    categoryKey,
    categoryLabel,
    delta,
    type Entry,
    preferred,
    projectSnapshot,
    purchaseStatuses,
    receiptStages,
    reference,
    statusOptions,
} from "./ledger";
import { invalidLines, webLink } from "./positions";
import { purchaseDraftLines } from "./purchases";
import type { Rates } from "./rates";
import { ReceiptDialog } from "./ReceiptDialog";
import { SlugField } from "./SlugField";
import { Definitions } from "./Specifications";
import { fieldRule, issue, normalizeValue, plain, type Rule } from "./specs";
import { stageName } from "./Stage";
import type { WorkspaceProps as Props } from "./Workspace";

const identityColumns = { base: 1, sm: 2 };
export function EntryForm({
    paths,
    prefs,
    rates,
    offline,
    initial,
    created,
    askRemoval,
    composition = false,
    t,
    parts,
    entries,
    done,
    save,
}: {
    created?: (row: Entry) => void;
    askRemoval?: Props["askRemoval"];
    composition?: boolean;
    initial: Entry;
    done: () => void;
    rates: Rates | null;
    offline: boolean;
} & Pick<Props, "paths" | "prefs" | "t" | "parts" | "entries" | "save">) {
    const [busy, setBusy] = React.useState(false);
    const [pending, confirm] = React.useState<Entry | null>(null);
    const remove = React.useCallback(
        () => askRemoval?.(initial, done),
        [askRemoval, initial, done],
    );
    const abort = React.useCallback(() => confirm(null), []);
    const submit = React.useCallback(
        async (row: Entry) => {
            setBusy(true);
            const saved = await save(row).finally(() => {
                setBusy(false);
                confirm(null);
            });
            if (saved && created && row.id < 0 && row.kind !== "category") {
                created(saved);
            } else if (saved) {
                done();
            }
        },
        [save, done, created],
    );
    const proceed = React.useCallback(() => {
        if (pending && !busy) {
            void submit(pending);
        }
    }, [pending, busy, submit]);
    const lists = React.useMemo(
        () => ({
            units: reference(entries, "units"),
            signs: reference(entries, "signs"),
            separators: reference(entries, "separators"),
            defaultSeparator: preferred(entries, "separators"),
        }),
        [entries],
    );
    const { kind } = initial;
    const purchase = kind === "purchase",
        expense = kind === "expense",
        project = kind === "project",
        category = kind === "category";
    const required = t("Required", "Обязательное поле", "Обов’язкове поле");
    const [initialValues] = React.useState(() =>
        purchase ? { ...initial, lines: purchaseDraftLines(initial.lines) } : initial,
    );
    const form = useForm({
        initialValues,
        validate: {
            name: (v) => (purchase || v.trim() ? null : required),
            fields: (names, data) => {
                if (new Set(names.map((n) => n.trim().toLowerCase())).size !== names.length) {
                    return t(
                        "Use distinct field names in this category.",
                        "Названия характеристик в этой категории должны отличаться.",
                        "Назви характеристик у цій категорії мають відрізнятися.",
                    );
                }
                for (const key of names) {
                    const rule = fieldRule(data.rules, key);
                    const error = issue(rule, rule.initial, t, true);
                    if (error) {
                        return key + " · " + error;
                    }
                }
                return null;
            },
            date: (v) => ((purchase || expense) && !v ? required : null),
            project: (v) => (expense && !v ? required : null),
            lines: (rows) =>
                purchase && rows.some((r) => !webLink(r.url) || !webLink(r.sellerUrl))
                    ? t(
                          "Check product and seller links",
                          "Проверьте ссылки на товар и продавца",
                          "Перевірте посилання на товар і продавця",
                      )
                    : invalidLines(kind, rows)
                      ? t(
                            "Check quantities and rates",
                            "Проверьте позиции и курс",
                            "Перевірте позиції та курс",
                        )
                      : null,
        },
    });
    const { getInputProps: props, values: v, setValues, setFieldValue } = form;
    const peers = React.useMemo(
        () => (project || category ? entries.filter((row) => row.kind === kind) : []),
        [entries, kind, project, category],
    );
    const setSlug = React.useCallback(
        (value: string) => setFieldValue("slug", value),
        [setFieldValue],
    );
    const setPhotos = React.useCallback((patch: GalleryChange) => setValues(patch), [setValues]);
    const setDocuments = React.useCallback(
        (files: Attachment[]) => setFieldValue("documents", files),
        [setFieldValue],
    );
    const [adding, setAdding] = React.useState<Rule | null>(null);
    const startField = React.useCallback(() => setAdding(plain), []);
    const cancelField = React.useCallback(() => setAdding(null), []);
    const [field, selectField] = React.useState("");
    const renameField = React.useCallback(
        (from: string, to: string) => {
            if (
                v.fields.some((key) => key.toLowerCase() === to.toLowerCase() && key !== from) ||
                (initial.fields.includes(to) &&
                    !v.fields.includes(to) &&
                    v.fieldRenames?.[to] !== from)
            ) {
                return false;
            }
            if (!from && adding) {
                form.setValues({ fields: [...v.fields, to], rules: { ...v.rules, [to]: adding } });
                selectField(to);
                setAdding(null);
                return true;
            }
            const origin =
                Object.entries(v.fieldRenames ?? {}).find(([, value]) => value === from)?.[0] ??
                from;
            const changes = { ...v.fieldRenames };
            if (origin === to) {
                delete changes[origin];
            } else if (initial.fields.includes(origin)) {
                Object.defineProperty(changes, origin, {
                    value: to,
                    enumerable: true,
                    configurable: true,
                });
            }
            const rules = { ...v.rules, [to]: fieldRule(v.rules, from) };
            delete rules[from];
            selectField(to);
            form.setValues({
                rules,
                fields: v.fields.map((key) => (key === from ? to : key)),
                fieldRenames: changes,
            });
            return true;
        },
        [v.fields, v.rules, v.fieldRenames, initial.fields, form, adding],
    );
    const reorderFields = React.useCallback(
        (names: string[]) => {
            if (!names.includes(field)) {
                selectField("");
            }
            setFieldValue("fields", names);
        },
        [setFieldValue, field],
    );
    const updateRule = React.useCallback(
        (name: string, rule: Rule) => {
            if (!name) {
                setAdding(rule);
            } else {
                setFieldValue("rules", (prev) => ({ ...prev, [name]: rule }));
            }
        },
        [setFieldValue],
    );
    const parents = React.useMemo(
        () =>
            (category ? Array.from(paths.values()) : [])
                .filter((path) => !path.some((row) => row.id === initial.id))
                .map((path) => ({
                    label: categoryLabel(path) ?? "",
                    value: String(path.at(-1)?.id),
                })),
        [paths, initial.id, category],
    );
    const parent = entries.find((row) => row.id === v.parent);
    const setParent = React.useCallback(
        (id: string | null) => setFieldValue("parent", id ? Number(id) : null),
        [setFieldValue],
    );
    const toggleActive = React.useCallback(
        (event: React.ChangeEvent<HTMLInputElement>) =>
            setFieldValue("inactive", !event.currentTarget.checked),
        [setFieldValue],
    );
    const setProject = React.useCallback(
        (value: string | null) => {
            const selected = entries.find(
                (row) => row.kind === "project" && row.id === Number(value),
            );
            setFieldValue("project", selected?.id ?? null);
            if (selected && initial.id < 0) {
                const prior = entries.find((row) => row.kind === "project" && row.id === v.project);
                if (
                    !v.lines.length ||
                    (prior?.lines.length === v.lines.length &&
                        prior.lines.every(
                            (line, i) =>
                                line.component === v.lines[i].component &&
                                line.quantity === v.lines[i].quantity,
                        ))
                ) {
                    setFieldValue("lines", projectSnapshot(selected));
                }
                if (!v.name.trim() || prior?.name === v.name) {
                    setFieldValue("name", selected.name);
                }
            }
        },
        [entries, initial.id, setFieldValue, v.lines, v.project, v.name],
    );
    const projects = React.useMemo(
        () =>
            (expense ? entries : [])
                .filter((e) => e.kind === "project")
                .map((e) => ({ label: e.name, value: String(e.id) })),
        [expense, entries],
    );
    const choices = React.useMemo(
        () =>
            (purchase
                ? purchaseStatuses(entries, v.status)
                : statusOptions(entries, "projects", v.status)
            ).map((value) => ({
                label: stageName(entries, purchase ? "purchases" : "projects", value, t),
                value,
            })),
        [purchase, t, entries, v.status],
    );
    const sectionName = project
        ? t("Projects", "Проекты", "Проєкти")
        : purchase
          ? t("Purchases", "Закупки", "Закупівлі")
          : expense
            ? t("Expenses", "Расходы", "Витрати")
            : t("Categories", "Категории", "Категорії");
    const activeSwitch = (
        <Switch
            checked={!v.inactive}
            onChange={toggleActive}
            label={
                category
                    ? t("Active category", "Активная категория", "Активна категорія")
                    : t("Active project", "Активный проект", "Активний проєкт")
            }
        />
    );
    const metadata = (
        <Stack gap="lg" className={category ? "categoryMetadata" : undefined}>
            {!composition && (
                <>
                    <h2>
                        {category
                            ? t("General settings", "Общие параметры", "Загальні параметри")
                            : purchase
                              ? t("About the order", "О заказе", "Про замовлення")
                              : project
                                ? t("About the project", "О проекте", "Про проєкт")
                                : t("Write-off", "Списание", "Списання")}
                    </h2>
                    <SimpleGrid cols={1} spacing="sm">
                        <TextInput
                            label={t("Name", "Название", "Назва")}
                            withAsterisk={!purchase}
                            {...props("name")}
                        />
                        {category && parents.length > 0 && (
                            <Select
                                searchable
                                clearable
                                label={t(
                                    "Parent category",
                                    "Родительская категория",
                                    "Батьківська категорія",
                                )}
                                placeholder={t("Top level", "Верхний уровень", "Верхній рівень")}
                                data={parents}
                                value={v.parent ? String(v.parent) : null}
                                onChange={setParent}
                            />
                        )}
                        {category && (
                            <SimpleGrid cols={identityColumns} className="categoryIdentity">
                                <SlugField row={v} records={peers} change={setSlug} t={t} />
                                {activeSwitch}
                            </SimpleGrid>
                        )}
                        {(project || purchase) && (
                            <Select
                                label={t("Status", "Статус", "Статус")}
                                data={choices}
                                allowDeselect={false}
                                {...props("status")}
                            />
                        )}
                        {expense && (
                            <Select
                                searchable
                                label={t("Project", "Проект", "Проєкт")}
                                data={projects}
                                value={v.project ? String(v.project) : null}
                                error={form.errors.project}
                                onChange={setProject}
                            />
                        )}
                        {(purchase || project) && (
                            <Autocomplete
                                data={reference(entries, purchase ? "stores" : "groups")}
                                label={
                                    purchase
                                        ? t("Store", "Магазин", "Магазин")
                                        : t("Group", "Группа", "Група")
                                }
                                {...props("group")}
                            />
                        )}
                        {purchase && (
                            <TextInput
                                label={t("Order number", "Номер заказа", "Номер замовлення")}
                                {...props("number")}
                            />
                        )}
                        {!category && !project && (
                            <TextInput
                                type="date"
                                label={t("Date", "Дата", "Дата")}
                                {...props("date")}
                            />
                        )}
                    </SimpleGrid>
                </>
            )}
            {!composition && project && activeSwitch}
            {project && (
                <>
                    <details>
                        <summary>
                            {t("Photos and documents", "Фото и документы", "Фото та документи")}
                        </summary>
                        <Stack>
                            <Gallery
                                photos={v.photos}
                                crops={v.crops}
                                t={t}
                                busy={busy}
                                setBusy={setBusy}
                                onChange={setPhotos}
                            />
                            <Documents
                                files={v.documents}
                                change={setDocuments}
                                t={t}
                                busy={busy}
                                setBusy={setBusy}
                            />
                        </Stack>
                    </details>
                    {!composition && (
                        <details>
                            <summary>{t("More settings", "Дополнительно", "Додатково")}</summary>
                            <SlugField row={v} records={peers} change={setSlug} t={t} />
                            <TextInput
                                type="date"
                                label={t("Date", "Дата", "Дата")}
                                {...props("date")}
                            />
                        </details>
                    )}
                </>
            )}
            {!composition && (
                <Textarea
                    label={t("Notes", "Заметки", "Нотатки")}
                    rows={category ? 1 : 3}
                    autosize={category}
                    {...props("notes")}
                />
            )}
            {category && parent && <InheritedFields t={t} path={paths.get(categoryKey(parent))} />}
        </Stack>
    );
    return (
        <form
            onSubmit={form.onSubmit(
                async (data) => {
                    if (busy || adding) {
                        return;
                    }
                    const rules = Object.fromEntries(
                        data.fields.map((key) => {
                            const rule = fieldRule(data.rules, key);
                            return [key, { ...rule, initial: normalizeValue(rule, rule.initial) }];
                        }),
                    );
                    const name =
                        data.name.trim() ||
                        (purchase
                            ? [data.group, data.number, data.date].filter(Boolean).join(" · ") ||
                              t("Order", "Заказ", "Замовлення")
                            : "");
                    const next = {
                        ...data,
                        name,
                        rules,
                        fieldRenames: Object.fromEntries(
                            Object.entries(data.fieldRenames ?? {}).filter(([, target]) =>
                                data.fields.includes(target),
                            ),
                        ),
                    };
                    const receipts = receiptStages(entries);
                    if (
                        purchase &&
                        delta(next, receipts) &&
                        (initial.id < 0 || !delta(initial, receipts))
                    ) {
                        confirm(next);
                    } else {
                        await submit(next);
                    }
                },
                (errors) => {
                    if (errors.name) {
                        selectField("");
                    } else if (errors.fields) {
                        selectField(
                            v.fields.find((key) => {
                                const rule = fieldRule(v.rules, key);
                                return issue(rule, rule.initial, t, true);
                            }) ?? "",
                        );
                    }
                },
            )}
        >
            {pending && (
                <ReceiptDialog
                    pending={pending}
                    t={t}
                    parts={parts}
                    busy={busy}
                    abort={abort}
                    proceed={proceed}
                />
            )}
            <Stack>
                <Group justify="space-between" className="editHeader">
                    <button type="button" onClick={done} disabled={busy}>
                        ‹ {sectionName}
                    </button>
                    <span>/</span>
                    <h2 className="spacer">
                        {(purchase && initial.number
                            ? t("Order", "Заказ", "Замовлення") + " " + initial.number
                            : initial.name) ||
                            (project
                                ? t("New project", "Новый проект", "Новий проєкт")
                                : category
                                  ? t("New category", "Новая категория", "Нова категорія")
                                  : purchase
                                    ? t("New order", "Новый заказ", "Нове замовлення")
                                    : t("New write-off", "Новое списание", "Нове списання"))}
                    </h2>
                    <Group>
                        <Button variant="default" onClick={done} disabled={busy}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button type="submit" disabled={busy || !!adding}>
                            {t("Save", "Сохранить", "Зберегти")}
                        </Button>
                    </Group>
                </Group>
                {category ? (
                    <Definitions
                        selected={field}
                        select={selectField}
                        rename={renameField}
                        reorder={reorderFields}
                        lists={lists}
                        t={t}
                        names={v.fields}
                        rules={v.rules}
                        update={updateRule}
                        adding={adding}
                        start={startField}
                        cancel={cancelField}
                        error={form.errors.fields}
                    >
                        {metadata}
                    </Definitions>
                ) : (
                    <div className={composition ? undefined : "formColumns"}>
                        <Stack className={composition ? undefined : "formRail"}>
                            {metadata}
                            {initial.id > 0 && askRemoval && (
                                <Button
                                    type="button"
                                    variant="default"
                                    mt="auto"
                                    disabled={busy}
                                    onClick={remove}
                                >
                                    {project
                                        ? t("Delete project", "Удалить проект", "Видалити проєкт")
                                        : purchase
                                          ? t(
                                                "Delete order",
                                                "Удалить заказ",
                                                "Видалити замовлення",
                                            )
                                          : t(
                                                "Undo expense",
                                                "Отменить списание",
                                                "Скасувати списання",
                                            )}
                                </Button>
                            )}
                        </Stack>
                        <EntryLines
                            original={initial}
                            form={form}
                            parts={parts}
                            paths={paths}
                            entries={entries}
                            t={t}
                            prefs={prefs}
                            rates={rates}
                            offline={offline}
                        />
                    </div>
                )}
            </Stack>
        </form>
    );
}
