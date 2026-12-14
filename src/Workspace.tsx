import {
    Autocomplete,
    Button,
    Group,
    NumberInput,
    ScrollArea,
    SegmentedControl,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    Tooltip,
    Textarea,
    TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { invoke } from "@tauri-apps/api/core";
import {
    Copy,
    Plus,
    Trash2,
    Info,
    Folder,
    FolderOpen,
    ChevronDown,
    ChevronRight,
    Microchip,
    Layers,
    ShoppingCart,
    CircleCheck,
    CirclePause,
} from "lucide-react";
import * as React from "react";

import { categories, type Part } from "./catalog";
import { CategoryRow } from "./CategoryRow";
import { Details, OrderLinks } from "./Details";
import { Gallery } from "./Gallery";
import { useJournal } from "./Journal";
import {
    categoryKey,
    categoryTotals,
    inventory,
    treePage,
    categoryLabel,
    type CategoryMove,
    copyPosition,
    emptyEntry,
    emptyLine,
    type Entry,
    type Line,
    overview,
    preferred,
    projectSnapshot,
    purchaseStatuses,
    reference,
    sections,
    statusOptions,
    total,
} from "./ledger";
import { EmptyPanel } from "./Preferences";
import { PurchaseItems } from "./PurchaseItems";

import { type AskRemoval, RemoveButton } from "./RemovalDialog";
import { SlugField } from "./SlugField";
import { SortRow } from "./SortRow";
import { Definitions } from "./Specifications";
import { fieldRule, issue, normalizeValue, type Rule } from "./specs";
import { Stage, stageName } from "./Stage";
import { desktop, type Preferences } from "./storage";
import { Photo, Picture, Tool, type Translate, translate } from "./ui";

const addIcon = <Plus size={16} />;
const currencies = ["UAH", "USD", "EUR", "CNY"];
type Props = {
    focusPart: (id: number) => void;
    paths: Map<string, Entry[]>;
    prefs: Preferences;
    moveCategory: (move: CategoryMove) => void;
    saveNotes: (notes: Entry[]) => Promise<boolean>;
    reorderNotes: (notes: Entry[]) => void;
    askRemoval: AskRemoval;
    demoMode: boolean;
    t: Translate;
    parts: Part[];
    entries: Entry[];
    page: number;
    labels: string[];
    save: (e: Entry) => Promise<boolean>;
    navigate: (i: number) => void;
    editing: (value: boolean) => void;
};
type Rates = { date: string; cached?: boolean; values: Record<string, number> };
function orderTotal(order: Entry, prefs: Preferences, rates: Rates | null) {
    const amount = total(order);
    const rate = rates?.values[prefs.currency];
    return (
        amount.toFixed(2) +
        " ₴" +
        (rate ? " · " + ((amount * 10000) / rate).toFixed(2) + " " + prefs.currency : "")
    );
}
function Position({
    entries,
    rates,
    row,
    part,
    kind,
    t,
    change,
    copy,
    remove,
}: {
    entries: Entry[];
    rates: Rates | null;
    row: Line;
    part: Part;
    kind: Entry["kind"];
    t: Translate;
    change: (change: Partial<Line>) => void;
    copy: () => void;
    remove: () => void;
}) {
    const quantity = React.useCallback(
        (v: number | string) => change({ quantity: Number(v) }),
        [change],
    );
    const amount = React.useCallback(
        (v: number | string) => change({ amount: Math.round(Number(v) * 100) }),
        [change],
    );
    const paid = React.useCallback(
        (value: string | number) =>
            change({ paid: value === "" ? null : Math.round(Number(value) * 100) }),
        [change],
    );
    const rate = React.useCallback(
        (v: number | string) => change({ rate: Math.round(Number(v) * 10000) }),
        [change],
    );
    const currency = React.useCallback(
        (v: string | null) => {
            if (v) {
                change({
                    currency: v,
                    paid: null,
                    rate: v === "UAH" ? 10000 : (rates?.values[v] ?? 0),
                });
            }
        },
        [change, rates],
    );
    const changeSeller = React.useCallback((seller: string) => change({ seller }), [change]);
    const changeDelivery = React.useCallback((delivery: string) => change({ delivery }), [change]);
    const text = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) =>
            change({ [e.currentTarget.name]: e.currentTarget.value }),
        [change],
    );
    return (
        <section className="position">
            <Group wrap="nowrap">
                <Photo p={part} />
                <div className="spacer">
                    <b>{part.name}</b>
                    <small>
                        {t("Stock", "Остаток", "Залишок")} · {part.stock}{" "}
                        {kind === "project" &&
                            row.quantity > part.stock &&
                            " · " +
                                t("Missing", "Не хватает", "Бракує") +
                                " " +
                                (row.quantity - part.stock)}
                    </small>
                </div>
                <Details part={part} entries={entries} t={t} />
                <NumberInput
                    w={125}
                    aria-label={t("Quantity", "Количество", "Кількість")}
                    min={1}
                    allowDecimal={false}
                    value={row.quantity}
                    onChange={quantity}
                />
                {kind === "purchase" && (
                    <Tool
                        icon={Copy}
                        label={t("Copy item", "Копировать позицию", "Копіювати позицію")}
                        click={copy}
                    />
                )}
                <Tool icon={Trash2} label={t("Remove", "Убрать", "Прибрати")} click={remove} />
            </Group>
            {kind === "purchase" && (
                <>
                    <SimpleGrid cols={3}>
                        <NumberInput
                            label={t("Unit price", "Цена за шт.", "Ціна за шт.")}
                            min={0}
                            decimalScale={2}
                            value={row.amount / 100}
                            onChange={amount}
                        />
                        <Select
                            label={t("Currency", "Валюта", "Валюта")}
                            data={currencies}
                            value={row.currency}
                            allowDeselect={false}
                            onChange={currency}
                        />
                        <NumberInput
                            label={t("Rate in UAH", "Курс в грн", "Курс у грн")}
                            min={0}
                            decimalScale={4}
                            disabled={row.currency === "UAH"}
                            value={row.rate / 10000}
                            onChange={rate}
                        />
                    </SimpleGrid>
                    {row.currency !== "UAH" && (
                        <Group>
                            <NumberInput
                                label={t(
                                    "Paid per unit · UAH",
                                    "Уплачено за штуку · грн",
                                    "Сплачено за штуку · грн",
                                )}
                                min={0}
                                decimalScale={2}
                                value={typeof row.paid !== "number" ? "" : row.paid / 100}
                                placeholder={((row.amount * row.rate) / 1000000).toFixed(2)}
                                onChange={paid}
                            />
                            {rates?.values[row.currency] && (
                                <small>
                                    {t(
                                        "Current equivalent",
                                        "По текущему курсу",
                                        "За поточним курсом",
                                    )}{" "}
                                    ·{" "}
                                    {((row.amount * rates.values[row.currency]) / 1000000).toFixed(
                                        2,
                                    )}{" "}
                                    ₴
                                </small>
                            )}
                        </Group>
                    )}
                    <OrderLinks line={row} t={t} />
                    <details>
                        <summary>
                            {t(
                                "Seller and delivery",
                                "Продавец и доставка",
                                "Продавець і доставка",
                            )}
                        </summary>
                        <SimpleGrid cols={2}>
                            <Autocomplete
                                data={reference(entries, "stores")}
                                label={t("Seller", "Продавец", "Продавець")}
                                name="seller"
                                value={row.seller}
                                onChange={changeSeller}
                            />
                            <TextInput
                                name="sellerUrl"
                                label={t(
                                    "Seller URL",
                                    "Ссылка на продавца",
                                    "Посилання на продавця",
                                )}
                                value={row.sellerUrl}
                                onChange={text}
                            />
                            <TextInput
                                label={t("Product URL", "Ссылка", "Посилання")}
                                name="url"
                                value={row.url}
                                onChange={text}
                            />
                            <Autocomplete
                                data={reference(entries, "carriers")}
                                label={t("Carrier", "Перевозчик", "Перевізник")}
                                name="delivery"
                                value={row.delivery}
                                onChange={changeDelivery}
                            />
                            <TextInput
                                label={t("Tracking number", "Трек-номер", "Трек-номер")}
                                name="tracking"
                                value={row.tracking}
                                onChange={text}
                            />
                        </SimpleGrid>
                    </details>
                </>
            )}
        </section>
    );
}

function EntryForm({
    paths,
    prefs,
    rates,
    offline,
    initial,
    composition = false,
    t,
    parts,
    entries,
    done,
    save,
}: {
    composition?: boolean;
    initial: Entry;
    done: () => void;
    rates: Rates | null;
    offline: boolean;
} & Pick<Props, "paths" | "prefs" | "t" | "parts" | "entries" | "save">) {
    const [busy, setBusy] = React.useState(false);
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
    const form = useForm({
        initialValues: initial,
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
            project: (v) => (expense && !v ? required : null),
            lines: (rows) =>
                (expense && !rows.length) ||
                rows.some((r) => r.quantity < 1 || (r.rate <= 0 && typeof r.paid !== "number"))
                    ? t(
                          "Check quantities and rates",
                          "Проверьте позиции и курс",
                          "Перевірте позиції та курс",
                      )
                    : null,
        },
    });
    const { getInputProps: props, values: v, setFieldValue } = form;
    const peers = React.useMemo(
        () => (project || category ? entries.filter((row) => row.kind === kind) : []),
        [entries, kind, project, category],
    );
    const setSlug = React.useCallback(
        (value: string) => setFieldValue("slug", value),
        [setFieldValue],
    );
    const setPhotos = React.useCallback(
        (photos: string[]) => setFieldValue("photos", photos),
        [setFieldValue],
    );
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
            form.setValues({
                rules,
                fields: v.fields.map((key) => (key === from ? to : key)),
                fieldRenames: changes,
            });
            return true;
        },
        [v.fields, v.rules, v.fieldRenames, initial.fields, form],
    );
    const reorderFields = React.useCallback(
        (names: string[]) => setFieldValue("fields", names),
        [setFieldValue],
    );
    const updateRule = React.useCallback(
        (name: string, rule: Rule) => setFieldValue("rules", (prev) => ({ ...prev, [name]: rule })),
        [setFieldValue],
    );
    const add = React.useCallback(
        (value: string | null) => {
            if (value !== null) {
                setFieldValue("lines", (old) => [
                    ...old,
                    { ...emptyLine, lineId: crypto.randomUUID(), component: Number(value) },
                ]);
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
    const inherited = parent
        ? Array.from(new Set(paths.get(categoryKey(parent))?.flatMap((row) => row.fields)))
        : [];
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
    const controls = React.useMemo(
        () =>
            v.lines.map((_, index) => ({
                copy: () => setFieldValue("lines", (old) => copyPosition(old, index)),
                change: (patch: Partial<Line>) =>
                    setFieldValue("lines", (old) =>
                        old.map((line, i) => (i === index ? Object.assign({}, line, patch) : line)),
                    ),
                remove: () =>
                    setFieldValue("lines", (old) => old.filter((_line, i) => i !== index)),
            })),
        [v.lines, setFieldValue],
    );
    const available = React.useMemo(() => {
        if (!project && !expense && !purchase) return [];
        const used = new Set(v.lines.map((line) => line.component));
        return parts
            .filter((p) => !used.has(p.id))
            .map((p) => ({ label: p.name + " · " + p.stock, value: String(p.id) }));
    }, [parts, v.lines, project, expense, purchase]);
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
    return (
        <form
            onSubmit={form.onSubmit(async (data) => {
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
                if (
                    await save({
                        ...data,
                        name,
                        rules,
                        fieldRenames: Object.fromEntries(
                            Object.entries(data.fieldRenames ?? {}).filter(([, target]) =>
                                data.fields.includes(target),
                            ),
                        ),
                    })
                ) {
                    done();
                }
            })}
        >
            <Stack>
                <Group justify="space-between">
                    <h2>
                        {initial.name ||
                            (project
                                ? t("New project", "Новый проект", "Новий проєкт")
                                : category
                                  ? t("New category", "Новая категория", "Нова категорія")
                                  : purchase
                                    ? t("New purchase", "Новая закупка", "Нова закупівля")
                                    : expense
                                      ? t("New expense", "Новый расход", "Нова витрата")
                                      : t("New note", "Новая заметка", "Нова нотатка"))}
                    </h2>
                    <Group>
                        <Button variant="default" onClick={done}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button type="submit" disabled={busy}>
                            {t("Save", "Сохранить", "Зберегти")}
                        </Button>
                    </Group>
                </Group>
                {!composition && (
                    <SimpleGrid cols={2}>
                        <TextInput
                            label={t("Name", "Название", "Назва")}
                            withAsterisk={!purchase}
                            {...props("name")}
                        />
                        {(project || category) && (
                            <SlugField row={v} records={peers} change={setSlug} t={t} />
                        )}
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
                        {!category && (
                            <TextInput
                                type="date"
                                label={t("Date", "Дата", "Дата")}
                                {...props("date")}
                            />
                        )}
                    </SimpleGrid>
                )}
                {!composition && (category || project) && (
                    <Switch
                        checked={!v.inactive}
                        onChange={toggleActive}
                        label={
                            category
                                ? t("Active category", "Активная категория", "Активна категорія")
                                : t("Active project", "Активный проект", "Активний проєкт")
                        }
                    />
                )}
                {category && inherited.length > 0 && (
                    <small>
                        {t("Inherited fields", "Наследуемые поля", "Успадковані поля")} ·{" "}
                        {inherited.join(" · ")}
                    </small>
                )}
                {category && (
                    <FieldAdd
                        names={v.fields}
                        change={reorderFields}
                        error={form.errors.fields}
                        t={t}
                    />
                )}
                {category && v.fields.length > 0 && (
                    <Definitions
                        rename={renameField}
                        reorder={reorderFields}
                        lists={lists}
                        t={t}
                        names={v.fields}
                        rules={v.rules}
                        update={updateRule}
                    />
                )}
                {(project || expense || purchase) && (
                    <>
                        <Select
                            searchable
                            label={t("Add component", "Добавить компонент", "Додати компонент")}
                            placeholder={t("Search…", "Поиск…", "Пошук…")}
                            data={available}
                            value={null}
                            onChange={add}
                            error={form.errors.lines}
                        />
                        {v.lines.map((line, i) => {
                            const part = parts.find((p) => p.id === line.component);
                            return part ? (
                                <Position
                                    entries={entries}
                                    rates={rates}
                                    key={line.lineId || part.id}
                                    row={line}
                                    part={part}
                                    kind={kind}
                                    t={t}
                                    {...controls[i]}
                                />
                            ) : null;
                        })}
                        {purchase && <h2>{orderTotal(v, prefs, rates)}</h2>}
                        {purchase && offline && (
                            <small>
                                {t(
                                    "NBU unavailable. Enter rates manually.",
                                    "НБУ недоступен. Введите курс вручную.",
                                    "НБУ недоступний. Введіть курс вручну.",
                                )}
                            </small>
                        )}
                        {purchase &&
                            rates &&
                            v.lines.every(
                                (line) => line.currency === "UAH" || rates.values[line.currency],
                            ) && (
                                <small>
                                    {prefs.usd || prefs.eur
                                        ? t("Configured rates", "Заданные курсы", "Задані курси")
                                        : t("At NBU rates", "По курсу НБУ", "За курсом НБУ")}{" "}
                                    {rates.cached && t("(cached)", "(сохранённые)", "(збережені)")}{" "}
                                    · {rates.date} · {total(v, rates.values).toFixed(2)} ₴
                                </small>
                            )}
                    </>
                )}
                {project && (
                    <Gallery
                        photos={v.photos}
                        t={t}
                        busy={busy}
                        setBusy={setBusy}
                        onChange={setPhotos}
                    />
                )}
                {!composition && (
                    <Textarea
                        label={t("Notes", "Заметки", "Нотатки")}
                        rows={kind === "note" ? 10 : 3}
                        {...props("notes")}
                    />
                )}
            </Stack>
        </form>
    );
}

function NotesForm({
    rows,
    saveNotes,
    done,
    t,
}: { rows: Entry[]; done: () => void } & Pick<Props, "saveNotes" | "t">) {
    const [original] = React.useState(rows);
    const form = useForm({ initialValues: { notes: original } });
    const [saving, setSaving] = React.useState(false);
    const append = React.useCallback(
        () => form.insertListItem("notes", emptyEntry("note")),
        [form],
    );
    const changes = form.values.notes.filter(
        (e, i) => e.name !== original[i]?.name || e.notes !== original[i]?.notes,
    );
    const valid = changes.length > 0 && changes.every((e) => e.name.trim());
    return (
        <form
            onSubmit={form.onSubmit(async () => {
                if (saving || !valid) {
                    return;
                }
                setSaving(true);
                if (await saveNotes(changes)) {
                    done();
                    return;
                }
                setSaving(false);
            })}
        >
            <Stack>
                <Group justify="space-between">
                    <h2>{t("Edit notes", "Редактирование заметок", "Редагування нотаток")}</h2>
                    <Group>
                        <Button variant="default" disabled={saving} onClick={done}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button type="submit" loading={saving} disabled={!valid}>
                            {t("Save all", "Сохранить все", "Зберегти всі")}
                        </Button>
                    </Group>
                </Group>
                {form.values.notes.map((e, i) => (
                    <Stack key={e.id > 0 ? e.id : -i - 1} gap="xs">
                        <TextInput
                            required
                            disabled={saving}
                            label={t("Name", "Название", "Назва")}
                            {...form.getInputProps("notes." + i + ".name")}
                        />
                        <Textarea
                            rows={4}
                            disabled={saving}
                            label={t("Notes", "Заметки", "Нотатки")}
                            {...form.getInputProps("notes." + i + ".notes")}
                        />
                    </Stack>
                ))}
                <Button variant="default" disabled={saving} onClick={append}>
                    {t("New note", "Новая заметка", "Нова нотатка")}
                </Button>
            </Stack>
        </form>
    );
}

export function Workspace({
    paths,
    focusPart,
    moveCategory,
    prefs,
    saveNotes,
    reorderNotes,
    askRemoval,
    demoMode,
    t,
    parts,
    entries,
    page,
    labels,
    save,
    navigate,
    editing,
}: Props) {
    const [batch, setBatch] = React.useState(false);
    const editNotes = React.useCallback(() => {
        setBatch(true);
        editing(true);
    }, [editing]);
    const [draft, setDraft] = React.useState<Entry | null>(null);
    const kind = sections[page];
    const [quote, setQuote] = React.useState<Rates | null>(null);
    const [offline, markOffline] = React.useState(false);
    React.useEffect(() => {
        let live = true;
        if (desktop && (kind === "purchase" || draft?.kind === "purchase")) {
            void invoke<Rates>("rates")
                .then((data) => {
                    if (live) {
                        setQuote(data);
                    }
                    return data;
                })
                .catch(() => {
                    if (live) {
                        markOffline(true);
                    }
                });
        }
        return () => {
            live = false;
        };
    }, [kind, draft?.kind]);
    const rates = React.useMemo(() => {
        if (!quote && !prefs.usd && !prefs.eur) {
            return null;
        }
        const values = { ...quote?.values };
        if (prefs.usd) {
            values.USD = prefs.usd;
        }
        if (prefs.eur) {
            values.EUR = prefs.eur;
        }
        return { date: quote?.date ?? "", cached: quote?.cached, values };
    }, [quote, prefs.usd, prefs.eur]);

    const [view, setView] = React.useState("orders");
    const purchaseTabs = React.useMemo(
        () => [
            { value: "orders", label: t("Orders", "Заказы", "Замовлення") },
            { value: "items", label: t("Items", "Позиции", "Позиції") },
        ],
        [t],
    );
    const items = kind === "purchase" && view === "items";

    const begin = React.useCallback(
        (entry: Entry) => {
            setDraft(entry);
            editing(true);
        },
        [editing],
    );
    const done = React.useCallback(() => {
        setBatch(false);
        setDraft(null);
        editing(false);
    }, [editing]);
    const create = React.useCallback(() => {
        const entry = emptyEntry(kind);
        if (kind === "project") {
            entry.status = preferred(entries, "projects");
        }
        if (kind === "purchase") {
            entry.status = preferred(entries, "purchases");
        }
        begin(entry);
    }, [begin, kind, entries]);
    const open = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => {
            const found = entries.find((e) => e.id === Number(event.currentTarget.value));
            if (found) {
                begin(found);
            }
        },
        [entries, begin],
    );
    const go = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => navigate(Number(event.currentTarget.value)),
        [navigate],
    );
    const rows = React.useMemo(() => {
        const selected =
            kind === "category"
                ? Array.from(paths.values(), (path) => path[path.length - 1])
                : entries.filter((e) => e.kind === kind);
        if (demoMode && kind === "category") {
            const samples = categories.map((c, i) => ({
                ...emptyEntry("category"),
                id: -i - 1,
                name: translate(t, c),
            }));
            return [...samples, ...selected];
        }
        return selected;
    }, [entries, kind, paths, demoMode, t]);
    const dashboard = React.useMemo(
        () => (page === 0 ? { ...overview(entries), ...inventory(parts) } : null),
        [entries, page, parts],
    );
    const journal = useJournal(
        entries,
        rows,
        kind,
        t,
        !items &&
            !draft &&
            (kind === "purchase" ||
                kind === "expense" ||
                kind === "project" ||
                kind === "category"),
    );
    const renderComposition = React.useCallback(
        (project: Entry, finish: () => void) => (
            <EntryForm
                paths={paths}
                composition
                initial={project}
                done={finish}
                t={t}
                entries={entries}
                parts={parts}
                prefs={prefs}
                rates={null}
                offline={false}
                save={save}
            />
        ),
        [entries, parts, prefs, save, t, paths],
    );
    const [folded, fold] = React.useState(new Set<number>());
    const tree = React.useMemo(
        () =>
            kind === "category"
                ? {
                      counts: categoryTotals(parts, paths),
                      parents: new Set(rows.map((e) => e.parent)),
                  }
                : null,
        [parts, paths, rows, kind],
    );
    const visible = tree ? treePage(journal.visible, paths) : journal.visible;
    return (
        <ScrollArea className="catalogScroll">
            <main className="workspace">
                {batch ? (
                    <NotesForm rows={rows} saveNotes={saveNotes} done={done} t={t} />
                ) : draft ? (
                    <EntryForm
                        paths={paths}
                        prefs={prefs}
                        rates={rates}
                        offline={offline}
                        initial={draft}
                        done={done}
                        t={t}
                        entries={entries}
                        parts={parts}
                        save={save}
                    />
                ) : (
                    <Stack gap="lg">
                        <Group justify="space-between">
                            <h1>{labels[page]}</h1>
                            {kind === "note" && (
                                <Button variant="default" onClick={editNotes}>
                                    {t(
                                        "Edit notes",
                                        "Редактирование заметок",
                                        "Редагування нотаток",
                                    )}
                                </Button>
                            )}
                            {kind && (rows.length > 0 || (demoMode && kind === "category")) && (
                                <Button leftSection={addIcon} onClick={create}>
                                    {t("Add", "Добавить", "Додати")}
                                </Button>
                            )}
                        </Group>
                        {kind === "purchase" && !!rows.length && (
                            <SegmentedControl data={purchaseTabs} value={view} onChange={setView} />
                        )}
                        {dashboard && (
                            <>
                                <SimpleGrid cols={{ base: 1, sm: 3 }}>
                                    {[
                                        {
                                            icon: Microchip,
                                            label: labels[1],
                                            value: parts.length,
                                            to: 1,
                                        },
                                        {
                                            icon: Layers,
                                            label: t(
                                                "Active projects",
                                                "Активные проекты",
                                                "Активні проєкти",
                                            ),
                                            value: dashboard.active,
                                            to: 3,
                                        },
                                        {
                                            icon: ShoppingCart,
                                            label: t(
                                                "Awaiting receipt",
                                                "Ожидают получения",
                                                "Очікують отримання",
                                            ),
                                            value: dashboard.pending,
                                            to: 4,
                                        },
                                    ].map(({ icon: Icon, label, value, to }) => (
                                        <button className="metric" key={to} value={to} onClick={go}>
                                            <Icon />
                                            <span>{label}</span>
                                            <strong>{value}</strong>
                                        </button>
                                    ))}
                                </SimpleGrid>
                                <section className="stockBoard">
                                    <Group justify="space-between">
                                        <h2>
                                            {t(
                                                "Units in stock",
                                                "Всего на складе",
                                                "Всього на складі",
                                            )}
                                        </h2>
                                        <strong>{dashboard.units.toLocaleString()}</strong>
                                    </Group>
                                    {parts.length > 0 ? (
                                        <>
                                            <div className="inventoryBar" aria-hidden="true">
                                                {[
                                                    dashboard.available,
                                                    dashboard.low,
                                                    dashboard.empty,
                                                ].map((n, i) => (
                                                    <span
                                                        key={i}
                                                        style={
                                                            { "--count": n } as React.CSSProperties
                                                        }
                                                    />
                                                ))}
                                            </div>
                                            <Group className="inventoryLegend">
                                                <span>
                                                    {t("5+ units", "От 5 шт.", "Від 5 шт.")} ·{" "}
                                                    {dashboard.available}
                                                </span>
                                                <span>
                                                    {t("1–4 units", "1–4 шт.", "1–4 шт.")} ·{" "}
                                                    {dashboard.low}
                                                </span>
                                                <span>
                                                    {t(
                                                        "Out of stock",
                                                        "Нет в наличии",
                                                        "Немає в наявності",
                                                    )}{" "}
                                                    · {dashboard.empty}
                                                </span>
                                            </Group>
                                        </>
                                    ) : (
                                        <Button variant="default" value="1" onClick={go}>
                                            {t(
                                                "Open components",
                                                "Перейти к компонентам",
                                                "Перейти до компонентів",
                                            )}
                                        </Button>
                                    )}
                                </section>
                                {dashboard.shortage.length > 0 && (
                                    <Stack gap="xs">
                                        <b>
                                            {t(
                                                "Running low",
                                                "Требуют пополнения",
                                                "Потребують поповнення",
                                            )}
                                        </b>
                                        {dashboard.shortage.map((p) => (
                                            <button
                                                key={p.id}
                                                className="record"
                                                onClick={() => focusPart(p.id)}
                                            >
                                                <b>{p.name}</b>
                                                <Group>
                                                    <span>{p.location}</span>
                                                    <strong>{p.stock}</strong>
                                                    <ChevronRight size={16} />
                                                </Group>
                                            </button>
                                        ))}
                                    </Stack>
                                )}
                                {Array.from(dashboard.stages.values()).some(Boolean) && (
                                    <Group>
                                        <b>{labels[3]}</b>
                                        {Array.from(dashboard.stages, ([key, n]) =>
                                            n > 0 ? (
                                                <span key={key}>
                                                    <Stage
                                                        entries={entries}
                                                        kind="projects"
                                                        value={key}
                                                        t={t}
                                                    />{" "}
                                                    · {n}
                                                </span>
                                            ) : null,
                                        )}
                                    </Group>
                                )}
                                {dashboard.pending > 0 && (
                                    <>
                                        <b>
                                            {t(
                                                "Awaiting receipt",
                                                "Ожидают получения",
                                                "Очікують отримання",
                                            )}{" "}
                                            · {dashboard.pending}
                                        </b>
                                        {dashboard.recent.map((order) => (
                                            <button
                                                key={order.id}
                                                className="record"
                                                value={order.id}
                                                onClick={open}
                                            >
                                                <div>
                                                    <b>{order.name}</b>
                                                    <small>
                                                        {order.date} · {order.group} ·{" "}
                                                        <Stage
                                                            entries={entries}
                                                            kind="purchases"
                                                            value={order.status}
                                                            t={t}
                                                        />
                                                    </small>
                                                </div>
                                                <strong>
                                                    {order.lines.length} · {total(order).toFixed(2)}{" "}
                                                    ₴
                                                </strong>
                                            </button>
                                        ))}
                                    </>
                                )}
                            </>
                        )}
                        {kind && !rows.length && !(demoMode && kind === "category") && (
                            <EmptyPanel t={t} page={page} action={create} />
                        )}
                        {journal.controls}
                        {!items && (
                            <Stack gap={tree ? "xs" : "md"}>
                                {visible.map((e, index) => {
                                    if (tree) {
                                        if (e.id < 0) {
                                            const c = categories[-e.id - 1];
                                            return (
                                                <div className="treeLine" key={c}>
                                                    <Folder size={18} />
                                                    <b>{translate(t, c)}</b>
                                                    <strong>
                                                        {
                                                            parts.filter((p) => p.category === c)
                                                                .length
                                                        }
                                                    </strong>
                                                </div>
                                            );
                                        }
                                        const path = paths.get(categoryKey(e)) ?? [e];
                                        if (
                                            !journal.filtered &&
                                            path.some(
                                                (node) => node.id !== e.id && folded.has(node.id),
                                            )
                                        )
                                            return null;
                                        const branch = tree.parents.has(e.id);
                                        const closed = !journal.filtered && folded.has(e.id);
                                        const status = e.inactive
                                            ? t("Inactive", "Неактивна", "Неактивна")
                                            : t("Active", "Активна", "Активна");
                                        const Status = e.inactive ? CirclePause : CircleCheck;
                                        return (
                                            <CategoryRow
                                                key={e.id}
                                                entry={e}
                                                paths={paths}
                                                entries={entries}
                                                save={moveCategory}
                                                t={t}
                                            >
                                                <div
                                                    className="treeLine"
                                                    style={
                                                        {
                                                            "--depth": path.length - 1,
                                                        } as React.CSSProperties
                                                    }
                                                >
                                                    {branch && !journal.filtered ? (
                                                        <Tool
                                                            icon={
                                                                closed ? ChevronRight : ChevronDown
                                                            }
                                                            label={
                                                                (closed
                                                                    ? t(
                                                                          "Expand",
                                                                          "Развернуть",
                                                                          "Розгорнути",
                                                                      )
                                                                    : t(
                                                                          "Collapse",
                                                                          "Свернуть",
                                                                          "Згорнути",
                                                                      )) +
                                                                " · " +
                                                                e.name
                                                            }
                                                            click={() =>
                                                                fold((prev) => {
                                                                    const next = new Set(prev);
                                                                    if (next.has(e.id))
                                                                        next.delete(e.id);
                                                                    else next.add(e.id);
                                                                    return next;
                                                                })
                                                            }
                                                        />
                                                    ) : (
                                                        <span className="leafMark">
                                                            {path.length > 1 ? "└" : ""}
                                                        </span>
                                                    )}
                                                    <button
                                                        value={e.id}
                                                        onClick={open}
                                                        title={e.name}
                                                    >
                                                        {branch && !closed ? (
                                                            <FolderOpen size={18} />
                                                        ) : (
                                                            <Folder size={18} />
                                                        )}
                                                        <b>{e.name}</b>
                                                        <Tooltip label={status}>
                                                            <Status
                                                                aria-label={status}
                                                                size={16}
                                                                className={
                                                                    e.inactive
                                                                        ? "paused"
                                                                        : "activeMark"
                                                                }
                                                            />
                                                        </Tooltip>
                                                        <strong>
                                                            {tree.counts.get(e.id) ?? 0}
                                                        </strong>
                                                    </button>
                                                </div>
                                                <RemoveButton record={e} ask={askRemoval} t={t} />
                                            </CategoryRow>
                                        );
                                    }
                                    const content = (
                                        <>
                                            <button value={e.id} className="record" onClick={open}>
                                                <div>
                                                    {e.kind === "project" &&
                                                        e.photos.length > 0 && (
                                                            <Picture
                                                                src={e.photos[0]}
                                                                width={64}
                                                                height={64}
                                                                alt={e.name}
                                                            />
                                                        )}
                                                    <b>{e.name}</b>
                                                    {e.status && (
                                                        <>
                                                            {" "}
                                                            ·{" "}
                                                            <Stage
                                                                entries={entries}
                                                                kind={
                                                                    e.kind === "purchase"
                                                                        ? "purchases"
                                                                        : "projects"
                                                                }
                                                                value={e.status}
                                                                t={t}
                                                            />
                                                        </>
                                                    )}
                                                    <small>
                                                        {[
                                                            e.inactive && kind === "project"
                                                                ? t(
                                                                      "Inactive",
                                                                      "Неактивен",
                                                                      "Неактивний",
                                                                  )
                                                                : "",
                                                            e.group,
                                                            e.number,
                                                            e.kind === "category" ? "" : e.date,

                                                            entries.find(
                                                                (project) =>
                                                                    project.id === e.project,
                                                            )?.name,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(" · ")}
                                                    </small>
                                                    {e.lines.map((line) => (
                                                        <div key={line.lineId || line.component}>
                                                            {
                                                                parts.find(
                                                                    (p) => p.id === line.component,
                                                                )?.name
                                                            }{" "}
                                                            × {line.quantity}
                                                        </div>
                                                    ))}
                                                    {e.fields.join(" · ")}
                                                    <p>{e.notes}</p>
                                                </div>
                                                <strong>
                                                    {kind === "purchase"
                                                        ? orderTotal(e, prefs, rates)
                                                        : "›"}
                                                </strong>
                                            </button>
                                            {e.kind === "project" && (
                                                <Details
                                                    project={e}
                                                    projectEditor={renderComposition}
                                                    parts={parts}
                                                    entries={entries}
                                                    t={t}
                                                />
                                            )}
                                            {(e.kind === "category" ||
                                                e.kind === "project" ||
                                                e.kind === "expense" ||
                                                e.kind === "purchase" ||
                                                e.kind === "note") && (
                                                <RemoveButton record={e} ask={askRemoval} t={t} />
                                            )}
                                        </>
                                    );
                                    return e.kind === "note" ? (
                                        <SortRow
                                            key={e.id}
                                            rows={rows}
                                            index={index}
                                            save={reorderNotes}
                                            t={t}
                                        >
                                            {content}
                                        </SortRow>
                                    ) : (
                                        <div className="recordActions" key={e.id}>
                                            {content}
                                        </div>
                                    );
                                })}
                            </Stack>
                        )}
                        {journal.pager}
                    </Stack>
                )}
                {kind === "purchase" && rows.length > 0 && (
                    <div hidden={!items || !!draft} className="itemList">
                        <PurchaseItems entries={entries} parts={parts} t={t} open={open} />
                    </div>
                )}
            </main>
        </ScrollArea>
    );
}

function FieldAdd({
    names,
    change,
    t,
    error,
}: {
    names: string[];
    change: (names: string[]) => void;
    t: Translate;
    error: React.ReactNode;
}) {
    const [value, set] = React.useState("");
    const [invalid, fail] = React.useState(false);
    const add = () => {
        const name = value.trim();
        if (!name || names.some((n) => n.toLowerCase() === name.toLowerCase())) {
            fail(true);
            return;
        }
        change([...names, name]);
        set("");
        fail(false);
    };
    const hint = t(
        "Press Enter or click + to add a specification. Expand a row to configure it.",
        "Нажмите Enter или + для добавления. Откройте строку для настройки характеристики.",
        "Натисніть Enter або + для додавання. Відкрийте рядок для налаштування характеристики.",
    );
    return (
        <Stack gap="xs">
            <Group gap="xs">
                <b>{t("Specifications", "Характеристики", "Характеристики")}</b>
                <Tooltip
                    label={hint}
                    multiline
                    w={260}
                    events={{ hover: true, focus: true, touch: true }}
                >
                    <button type="button" aria-label={hint}>
                        <Info size={16} />
                    </button>
                </Tooltip>
            </Group>
            <TextInput
                aria-label={t(
                    "Specification name",
                    "Название характеристики",
                    "Назва характеристики",
                )}
                placeholder={t("e.g. Voltage", "Например, напряжение", "Наприклад, напруга")}
                value={value}
                onChange={(e) => {
                    set(e.currentTarget.value);
                    fail(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        add();
                    }
                }}
                rightSection={
                    <Tool
                        icon={Plus}
                        label={t(
                            "Add specification",
                            "Добавить характеристику",
                            "Додати характеристику",
                        )}
                        click={add}
                    />
                }
                error={
                    invalid
                        ? t(
                              "Enter a unique name",
                              "Введите уникальное название",
                              "Введіть унікальну назву",
                          )
                        : error
                }
            />
        </Stack>
    );
}
