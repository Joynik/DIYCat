import { References, ValueList } from "./References";
import { Button, ColorInput, Group, Popover, ScrollArea, Select, Stack, Tabs } from "@mantine/core";
import {
    Archive,
    Boxes,
    Check,
    ChevronRight,
    Database,
    Folder,
    Languages,
    Microchip,
    Moon,
    Notebook,
    Palette,
    Plus,
    Receipt,
    ShoppingCart,
    Sun,
    Tags,
} from "lucide-react";
import * as React from "react";

import { Backup } from "./Backup";
import type { Part } from "./catalog";
import {
    applyMovement,
    emptyEntry,
    type Entry,
    parseList,
    purchaseStatuses,
    type StatusKind,
    statusOptions,
} from "./ledger";
import { LocalOptions, type LocalProps } from "./LocalOptions";
import { MediaCheck } from "./MediaCheck";
import { StageEditor, stageName } from "./Stage";
import { desktop, type Preferences } from "./storage";
import { type Translate } from "./ui";
const colors = ["#ffad0a", "#3483fa", "#de4238", "#ffdb22", "#865de1", "#16a481"];
const tones = colors.map((color) => ({ color, style: { backgroundColor: color } }));
const pickerProps = { withinPortal: false };
const plus = <Plus size={17} />;
export function Appearance({
    dark,
    accent,
    t,
    pref,
}: {
    dark: boolean;
    accent: string;
    t: Translate;
    pref: (p: Partial<Preferences>) => void;
}) {
    const label = t("Appearance", "Оформление", "Оформлення");
    const [custom, editColor] = React.useState(accent);
    const resetColor = React.useCallback(() => editColor(accent), [accent]);
    const [opened, set] = React.useState(false);
    const toggle = React.useCallback(() => set((v) => !v), []);
    const select = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) =>
            pref({ dark: e.currentTarget.value === "dark" }),
        [pref],
    );
    const tint = React.useCallback(
        (value: string) => {
            editColor(value);
            if (/^#[0-9a-f]{6}$/i.test(value)) {
                pref({ accent: value });
            }
        },
        [pref],
    );
    const swatch = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => tint(e.currentTarget.value),
        [tint],
    );
    return (
        <Popover
            opened={opened}
            onChange={set}
            position="right-end"
            offset={16}
            width={300}
            shadow="lg"
            radius="lg"
            trapFocus
            returnFocus
        >
            <Popover.Target>
                <button
                    className="appearance"
                    onClick={toggle}
                    title={label}
                    aria-label={label}
                    aria-expanded={opened}
                >
                    <Palette size={19} />
                    <span>{label}</span>
                    <i />
                    <ChevronRight size={15} />
                </button>
            </Popover.Target>
            <Popover.Dropdown>
                <Stack>
                    <b>{label}</b>
                    <div className="modes">
                        {["light", "dark"].map((value, i) => (
                            <button
                                key={value}
                                className="mode"
                                value={value}
                                aria-pressed={dark === !!i}
                                onClick={select}
                            >
                                <i aria-hidden="true" />
                                {i ? <Moon size={15} /> : <Sun size={15} />}
                                {i ? t("Dark", "Тёмная", "Темна") : t("Light", "Светлая", "Світла")}
                            </button>
                        ))}
                    </div>
                    <div className="tones">
                        {tones.map(({ color, style }) => (
                            <button
                                key={color}
                                value={color}
                                aria-label={color}
                                aria-pressed={accent.toLowerCase() === color}
                                onClick={swatch}
                                style={style}
                            >
                                {accent.toLowerCase() === color && <Check size={15} />}
                            </button>
                        ))}
                    </div>
                    <ColorInput
                        label={t("Accent color", "Цвет акцента", "Колір акценту")}
                        format="hex"
                        value={custom}
                        onBlur={resetColor}
                        onChange={tint}
                        popoverProps={pickerProps}
                    />
                </Stack>
            </Popover.Dropdown>
        </Popover>
    );
}
const emptyIcons = [Boxes, Microchip, Boxes, Folder, ShoppingCart, Receipt, Notebook];
export function EmptyPanel({
    page,
    t,
    action,
    hasCategory,
}: {
    page: number;
    t: Translate;
    action: () => void;
    hasCategory?: boolean;
}) {
    const Icon = emptyIcons[page];
    const prompts = [
        "",
        hasCategory
            ? t("Add your first component", "Добавьте первый компонент", "Додайте перший компонент")
            : t(
                  "Create a category first",
                  "Сначала создайте категорию",
                  "Спочатку створіть категорію",
              ),
        t("Create your first category", "Создайте первую категорию", "Створіть першу категорію"),
        t("Start a project", "Создайте первый проект", "Створіть перший проєкт"),
        t("Record your first purchase", "Добавьте первую закупку", "Додайте першу закупівлю"),
        t("Record a project expense", "Добавьте расход по проекту", "Додайте витрату на проєкт"),
        t("Write your first note", "Создайте первую заметку", "Створіть першу нотатку"),
    ];
    const hints = [
        "",
        t(
            "Categories define which specifications appear on each card.",
            "Категория определяет набор характеристик в карточке.",
            "Категорія визначає набір характеристик у картці.",
        ),
        t(
            "Group similar parts and define their shared fields.",
            "Объедините похожие детали и задайте общие характеристики.",
            "Об’єднайте схожі деталі й задайте спільні характеристики.",
        ),
        t(
            "Plan the parts list and attach photos. Planning leaves stock unchanged.",
            "Составьте список деталей и добавьте фото. При планировании остатки не меняются.",
            "Складіть список деталей і додайте фото. Під час планування залишки не змінюються.",
        ),
        t(
            "Received purchases increase stock.",
            "Полученные закупки пополняют склад.",
            "Отримані закупівлі поповнюють склад.",
        ),
        t(
            "Choose a project and the parts you used.",
            "Выберите проект и укажите использованные детали.",
            "Виберіть проєкт і вкажіть використані деталі.",
        ),
        t(
            "Keep wiring tips and test results here.",
            "Записывайте схемы подключения и результаты проверок.",
            "Занотовуйте схеми підключення й результати перевірок.",
        ),
    ];
    return (
        <section className="blankSlate">
            <div className="trace">
                <Icon size={38} strokeWidth={1.6} />
            </div>
            <h2>{prompts[page]}</h2>
            <p>{hints[page]}</p>
            <Button leftSection={plus} onClick={action}>
                {page === 1 && !hasCategory
                    ? t("Categories", "Категории", "Категорії")
                    : t("Add", "Добавить", "Додати")}
            </Button>
        </section>
    );
}
type Options = {
    parts: Part[];
    t: Translate;
    entries: Entry[];
    save: (e: Entry) => Promise<boolean>;
    editing: (v: boolean) => void;
};
function StatusEditor({ t, parts, entries, save, editing }: Options) {
    const [draft, set] = React.useState<Entry | null>(null);
    const [pending, setPending] = React.useState(false);
    const [text, update] = React.useState("");
    const kinds: StatusKind[] = ["components", "projects", "purchases"];
    const open = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            const key =
                e.currentTarget.value === "projects"
                    ? "projects"
                    : e.currentTarget.value === "purchases"
                      ? "purchases"
                      : "components";
            const row = entries.find((x) => x.kind === "reference" && x.name === key) ?? {
                ...emptyEntry("reference"),
                name: key,
            };
            set({ ...emptyEntry("reference"), ...row });
            update(statusOptions(entries, key).join("\n"));
            editing(true);
        },
        [entries, editing],
    );
    const close = React.useCallback(() => {
        set(null);
        editing(false);
    }, [editing]);
    const fields = React.useMemo(() => {
        const items = parseList(text);
        if (
            draft?.name === "purchases" &&
            items?.some((x) => ["received", "получено", "отримано"].includes(x.toLowerCase()))
        ) {
            return null;
        }
        return items;
    }, [text, draft]);
    const patch = React.useCallback(
        (changes: Partial<Entry>) => set((old) => (old ? { ...old, ...changes } : null)),
        [],
    );
    const chooseDefault = React.useCallback(
        (value: string | null) => patch({ defaultValue: value ?? "" }),
        [patch],
    );
    const preview = React.useMemo(() => {
        if (!draft || !fields) {
            return null;
        }
        const labels = Object.fromEntries(
            Object.entries(draft.labels)
                .filter(([, v]) => v.trim())
                .map(([key, v]) => [key, v.trim()]),
        );
        const next = {
            ...draft,
            defaultValue: fields.includes(draft.defaultValue) ? draft.defaultValue : "",
            fields,
            labels,
            receipts: draft.receipts.filter((key) => fields.includes(key)),
        };
        const after = applyMovement(parts, undefined, next, entries);
        return {
            next,
            changes:
                after === parts
                    ? []
                    : after.flatMap((p, i) =>
                          p.stock === parts[i].stock
                              ? []
                              : [
                                    {
                                        id: p.id,
                                        name: p.name,
                                        before: parts[i].stock,
                                        after: p.stock,
                                    },
                                ],
                      ),
        };
    }, [draft, fields, entries, parts]);
    const submit = React.useCallback(async () => {
        if (preview && fields?.length && (await save(preview.next))) {
            close();
        }
    }, [preview, fields, save, close]);
    const label = (s: string) =>
        s === "components"
            ? t("Components", "Компоненты", "Компоненти")
            : s === "purchases"
              ? t("Purchases", "Закупки", "Закупівлі")
              : t("Projects", "Проекты", "Проєкти");
    return (
        <Stack>
            {draft ? (
                <>
                    <ValueList
                        pending={setPending}
                        t={t}
                        label={label(draft.name)}
                        description={
                            draft.name === "purchases"
                                ? t(
                                      "Receipt settings also affect existing orders.",
                                      "Изменения влияют и на старые закупки.",
                                      "Зміни впливають і на попередні закупівлі.",
                                  )
                                : t(
                                      "Clear the default to use the first.",
                                      "Без явного выбора используется первый.",
                                      "Без явного вибору використовується перший.",
                                  )
                        }
                        value={text}
                        onChange={update}
                        error={
                            !fields?.length
                                ? t(
                                      "Enter unique names up to 120 characters",
                                      "Введите уникальные названия до 120 символов",
                                      "Введіть унікальні назви до 120 символів",
                                  )
                                : undefined
                        }
                    />
                    {fields && fields.length > 0 && (
                        <Select
                            label={t("Default status", "Статус по умолчанию", "Типовий статус")}
                            data={fields}
                            clearable
                            placeholder={fields[0]}
                            value={preview?.next.defaultValue || null}
                            onChange={chooseDefault}
                        />
                    )}
                    {fields &&
                        [...fields, ...(draft.name === "purchases" ? ["received"] : [])].map(
                            (value) => (
                                <StageEditor
                                    key={value}
                                    value={value}
                                    draft={draft}
                                    change={patch}
                                    t={t}
                                />
                            ),
                        )}
                    {preview && preview.changes.length > 0 && (
                        <>
                            <b>{t("Stock changes", "Изменения остатков", "Зміни залишків")}</b>
                            {preview.changes.map((row) => (
                                <small key={row.id}>
                                    {row.name} · {row.before} → {row.after}
                                </small>
                            ))}
                        </>
                    )}
                    <Group justify="end">
                        <Button variant="default" onClick={close}>
                            {t("Cancel", "Отмена", "Скасувати")}
                        </Button>
                        <Button onClick={submit} disabled={pending || !fields?.length}>
                            {t("Save", "Сохранить", "Зберегти")}
                        </Button>
                    </Group>
                </>
            ) : (
                kinds.map((key) => (
                    <button className="record" key={key} value={key} onClick={open}>
                        <b>{label(key)}</b>
                        <small>
                            {(key === "purchases"
                                ? purchaseStatuses(entries)
                                : statusOptions(entries, key)
                            )
                                .map((v) => stageName(entries, key, v, t))
                                .join(" · ")}
                        </small>
                        <ChevronRight size={16} />
                    </button>
                ))
            )}
        </Stack>
    );
}
export function PreferencesPage({
    prefs,
    pref,
    title,
    path,
    connected,
    actions,
    locked,
    language,
    exchange,
    initialCsv,
    ...opts
}: Options &
    LocalProps & {
        title: string;
        path: string;
        connected: string;
        actions: React.ReactNode;
        locked: boolean;
        language: React.ReactNode;
        exchange: React.ReactNode;
        initialCsv: boolean;
    }) {
    const { t } = opts;
    return (
        <ScrollArea className="catalogScroll">
            <main className="preferences">
                <h1>{title}</h1>
                <Tabs defaultValue={initialCsv ? "csv" : "interface"} keepMounted={false}>
                    <Tabs.List>
                        {[
                            ["interface", t("Interface", "Интерфейс", "Інтерфейс")],
                            ["library", t("Library", "Библиотека", "Бібліотека")],
                            ["backup", t("Backups", "Резервные копии", "Резервні копії")],
                            ["lists", t("Reference lists", "Справочники", "Довідники")],
                            ["status", t("Statuses", "Статусы", "Статуси")],
                            ["csv", t("CSV import", "Импорт CSV", "Імпорт CSV")],
                        ].map(([key, label]) => (
                            <Tabs.Tab key={key} value={key} disabled={locked}>
                                {label}
                            </Tabs.Tab>
                        ))}
                    </Tabs.List>
                    <Tabs.Panel value="interface">
                        <section>
                            <h2>
                                <Languages />
                                {t("Language", "Язык", "Мова")}
                            </h2>
                            {language}
                        </section>
                        <LocalOptions t={t} prefs={prefs} pref={pref} />
                    </Tabs.Panel>
                    <Tabs.Panel value="library">
                        <section>
                            <h2>
                                <Database />
                                {t("Library", "Библиотека", "Бібліотека")}
                            </h2>
                            <Stack>
                                <p>
                                    {path ||
                                        t(
                                            "Demo · changes are temporary",
                                            "Демо без сохранения",
                                            "Демо без збереження",
                                        )}
                                </p>
                                {desktop && actions}
                                {desktop && connected && (
                                    <MediaCheck
                                        key={connected}
                                        uuid={connected}
                                        t={t}
                                        locked={locked}
                                    />
                                )}
                            </Stack>
                        </section>
                    </Tabs.Panel>
                    <Tabs.Panel value="backup">
                        <section>
                            <h2>
                                <Archive />
                                {t("Backups", "Резервные копии", "Резервні копії")}
                            </h2>
                            {desktop ? (
                                <Backup t={t} disabled={locked} connected={!!connected} />
                            ) : (
                                <p>
                                    {t(
                                        "Available in the desktop app.",
                                        "Доступно в приложении для macOS.",
                                        "Доступно в застосунку для macOS.",
                                    )}
                                </p>
                            )}
                        </section>
                    </Tabs.Panel>
                    <Tabs.Panel value="status">
                        <section>
                            <h2>
                                <Tags />
                                {t("Statuses", "Статусы", "Статуси")}
                            </h2>
                            <StatusEditor {...opts} />
                        </section>
                    </Tabs.Panel>
                    <Tabs.Panel value="lists" pt="lg">
                        <References {...opts} />
                    </Tabs.Panel>
                    <Tabs.Panel value="csv" pt="lg">
                        {exchange}
                    </Tabs.Panel>
                </Tabs>
            </main>
        </ScrollArea>
    );
}
