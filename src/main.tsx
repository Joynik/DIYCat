import {
    Button,
    ColorInput,
    Group,
    MantineProvider,
    Modal,
    ScrollArea,
    SegmentedControl,
    Select,
    Stack,
    Switch,
    TextInput,
} from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import {
    BookOpen,
    Boxes,
    ChevronLeft,
    ChevronRight,
    Copy,
    FileSpreadsheet,
    Folder,
    House,
    LayoutGrid,
    List,
    Microchip,
    Notebook,
    Palette,
    PanelRight,
    PawPrint,
    PenLine,
    Plus,
    Receipt,
    Search,
    Settings,
    ShoppingCart,
    X,
} from "lucide-react";
import * as React from "react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { Backup, useSchedule } from "./Backup";
import { blank, categories, demo, duplicatePart, fields, matches, type Part } from "./catalog";
import { Editor } from "./Editor";
import { Exchange } from "./Exchange";
import { applyMovement, categoryLabel, categoryPaths, type Entry, localFields } from "./ledger";
import { defaults, displayValue, fieldRule, inheritedRules } from "./specs";
import {
    desktop,
    type Library,
    loadPreferences,
    openLibrary,
    type Preferences,
    writeEntry,
    writePart,
    writePreferences,
} from "./storage";
import { Photo, theme, Tool, type Translate, translate } from "./ui";
import { Workspace } from "./Workspace";

const paletteIcon = <Palette size={16} />;
const plusIcon = <Plus size={17} />;
const searchIcon = <Search size={17} />;
const editIcon = <PenLine size={16} />;
const languages = [
    { label: "English", value: "en" },
    { label: "Русский", value: "ru" },
    { label: "Українська", value: "uk" },
];
const swatches = ["#ffad0a", "#3483fa", "#de4238", "#ffdb22", "#009988", "#865de1"];
const options = [
    categories,
    ["Standard", "Archived"],
    ["Active", "Inactive"],
    ["Available", "Low stock", "Out of stock"],
];

const summaryLabels = ["Active", "Low stock", "Out of stock"];
const cells = Array.from({ length: 12 }, (_, i) => i + 1);
function App({
    initial,
    library,
    problem,
}: {
    initial: Preferences;
    library: Library | null;
    problem: string;
}) {
    const [prefs, setPrefs] = useState(initial);
    const [error, fail] = useState(problem);
    const [connected, connect] = useState(library?.uuid ?? "");
    useSchedule(connected, fail);
    const [path, setPath] = useState(library?.path ?? "");
    const [welcome, ask] = useState(desktop && !library);
    const [busy, setBusy] = useState(false);
    const clearError = React.useCallback(() => fail(""), []);
    const { lang, dark, accent, compact, grid, hide } = prefs;
    const prefsRef = React.useRef(initial);
    const pref = React.useCallback((changes: Partial<Preferences>) => {
        const updated = { ...prefsRef.current, ...changes };
        prefsRef.current = updated;
        setPrefs(updated);
        void writePreferences(updated).catch((e: unknown) => fail(String(e)));
    }, []);
    useEffect(() => {
        document.documentElement.lang = lang;
    }, [lang]);
    const t = React.useCallback<Translate>(
        (en, ru, uk) => (lang === "ru" ? ru : lang === "uk" ? uk : en),
        [lang],
    );
    const [entries, setEntries] = useState<Entry[]>(library?.entries ?? []);
    const [page, navigate] = useState(1);
    const [editing, markEditing] = useState(false);
    const go = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => navigate(Number(event.currentTarget.value)),
        [],
    );
    const [parts, setParts] = useState(library?.parts ?? demo);
    const refreshCatalog = React.useCallback((data: Library) => {
        setEntries(data.entries);
        setParts(data.parts);
    }, []);
    const paths = React.useMemo(() => categoryPaths(entries), [entries]);
    const rules = React.useMemo(
        () => new Map(Array.from(paths, ([key, branch]) => [key, inheritedRules(branch)])),
        [paths],
    );
    const definitions = React.useMemo(
        () => ({ ...(!connected ? fields : {}), ...localFields(entries, connected ? parts : []) }),
        [connected, entries, parts],
    );
    const names = React.useMemo(() => Object.keys(definitions), [definitions]);
    const choices = React.useMemo(
        () =>
            options.map((opts, i) =>
                (i === 0 ? names : opts).map((value) => ({
                    value,
                    label:
                        i === 0
                            ? (categoryLabel(paths.get(value)) ??
                              (connected ? value : translate(t, value)))
                            : translate(t, value),
                })),
            ),
        [t, names, connected, paths],
    );
    const tr = (s: string) => translate(t, s);

    const [id, select] = useState(0);
    const [q, search] = useState("");
    const [filters, filter] = useState(["", "", "", ""]);
    const [fav, star] = useState(false);
    const [settings, show] = useState(false);
    const [draft, edit] = useState<Part | null>(null);
    useEffect(() => {
        let active = true;
        const refresh = () => {
            if (!connected || busy || draft || editing || settings) {
                return;
            }
            void openLibrary()
                .then((data) => {
                    if (active && data?.uuid === connected && data.path === path) {
                        setParts(data.parts);
                        setEntries(data.entries ?? []);
                    }
                    return data;
                })
                .catch((e: unknown) => {
                    if (active) {
                        fail(String(e));
                    }
                });
        };
        window.addEventListener("focus", refresh);
        return () => {
            active = false;
            window.removeEventListener("focus", refresh);
        };
    }, [connected, path, busy, draft, editing, settings]);
    const input = React.useRef<HTMLInputElement>(null);
    useHotkeys([["mod+k", () => input.current?.focus()]], []);
    const list = React.useMemo(
        () => parts.filter((p) => matches(p, q, filters, fav, paths.get(p.category))),
        [parts, q, filters, fav, paths],
    );
    const item = React.useMemo(() => list.find((p) => p.id === id) ?? list[0], [list, id]);
    const specs = React.useMemo(() => {
        if (!item) {
            return {};
        }
        const schema = rules.get(item.category) ?? {};
        const { values, units } = defaults(schema, item);
        return Object.fromEntries(
            Object.entries(values).map(([key, value]) => [
                key,
                displayValue(fieldRule(schema, key), value, units[key], t),
            ]),
        );
    }, [item, rules, t]);
    const reset = React.useCallback(() => {
        search("");
        filter(["", "", "", ""]);
        star(false);
    }, []);
    const title = t("Components", "Компоненты", "Компоненти");
    const appearance = t("Appearance", "Оформление", "Оформлення");
    const location = t("Location", "Ячейка", "Комірка");
    const stock = t("Stock", "Остаток", "Залишок");
    const category = t("Category", "Категория", "Категорія");
    const favorite = t("Favorites", "Избранное", "Обране");
    const nav = [
        House,
        Microchip,
        Boxes,
        Folder,
        ShoppingCart,
        Receipt,
        Notebook,
        BookOpen,
        FileSpreadsheet,
    ];
    const labels = React.useMemo(
        () => [
            t("Overview", "Обзор", "Огляд"),
            title,
            t("Categories", "Категории", "Категорії"),
            t("Projects", "Проекты", "Проєкти"),
            t("Purchases", "Закупки", "Закупівлі"),
            t("Expenses", "Расходы", "Витрати"),
            t("Notes", "Заметки", "Нотатки"),
            t("Reference lists", "Справочники", "Довідники"),
            t("CSV exchange", "Обмен CSV", "Обмін CSV"),
        ],
        [t, title],
    );
    const filterLabels = [
        category,
        t("Status", "Статус", "Статус"),
        t("Activity", "Активность", "Активність"),
        stock,
    ];
    const toggleNav = React.useCallback(() => pref({ compact: !compact }), [compact, pref]);
    const openSettings = React.useCallback(() => show(true), []);
    const closeSettings = React.useCallback(() => show(false), []);
    const setLanguage = React.useCallback((value: string) => pref({ lang: value }), [pref]);
    const setDark = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => pref({ dark: e.currentTarget.checked }),
        [pref],
    );
    const setAccent = React.useCallback(
        (v: string) => {
            if (/^#[0-9a-f]{6}$/i.test(v)) {
                pref({ accent: v });
            }
        },
        [pref],
    );
    const cancelEdit = React.useCallback(() => edit(null), []);
    const enterDemo = React.useCallback(() => ask(false), []);
    const chooseFolder = React.useCallback(
        async (create: boolean) => {
            setBusy(true);
            try {
                const selected = await openLibrary(create);
                if (selected) {
                    connect(selected.uuid);
                    setPath(selected.path);
                    setParts(selected.parts);
                    setEntries(selected.entries ?? []);
                    navigate(1);
                    reset();
                    select(selected.parts[0]?.id ?? 0);
                    ask(false);
                    show(false);
                }
            } catch (e) {
                fail(String(e));
            } finally {
                setBusy(false);
            }
        },
        [reset],
    );
    const createLibrary = React.useCallback(() => {
        void chooseFolder(true);
    }, [chooseFolder]);
    const existingLibrary = React.useCallback(() => {
        void chooseFolder(false);
    }, [chooseFolder]);
    const persist = React.useCallback(
        async (p: Part, editor: boolean) => {
            setBusy(true);
            try {
                const saved = connected
                    ? await writePart(connected, p)
                    : p.id < 0
                      ? { ...p, id: parts.length }
                      : p;
                setParts((old) =>
                    p.id < 0
                        ? [saved, ...old]
                        : old.map((row) => (row.id === saved.id ? saved : row)),
                );
                if (editor) {
                    if (!matches(saved, q, filters, fav, paths.get(saved.category))) {
                        reset();
                    }
                    select(saved.id);
                    edit(null);
                }
            } catch (e) {
                fail(String(e));
            } finally {
                setBusy(false);
            }
        },
        [connected, parts.length, q, filters, fav, reset, paths],
    );
    const saveEntry = React.useCallback(
        async (entry: Entry) => {
            const prior = entries.find((e) => e.id === entry.id);
            if (
                entry.kind === "category" &&
                Object.keys(definitions).some(
                    (k) => k.toLowerCase() === entry.name.trim().toLowerCase() && k !== prior?.name,
                )
            ) {
                fail(t("Category already exists", "Категория уже есть", "Категорія вже існує"));
                return false;
            }
            const adjusted = applyMovement(parts, prior, entry);
            if (adjusted.some((p) => p.stock < 0)) {
                fail(t("Insufficient stock", "Недостаточно на складе", "Недостатньо на складі"));
                return false;
            }
            setBusy(true);
            try {
                const saved = connected
                    ? await writeEntry(connected, entry)
                    : {
                          ...entry,
                          name: entry.name.trim(),
                          id: prior?.id ?? entries.length + 1,
                          revision: entry.revision + 1,
                      };
                setEntries((old) =>
                    prior ? old.map((row) => (row.id === saved.id ? saved : row)) : [saved, ...old],
                );
                setParts(adjusted);
                return true;
            } catch (e) {
                fail(String(e));
                return false;
            } finally {
                setBusy(false);
            }
        },
        [connected, entries, parts, definitions, t],
    );
    const savePart = React.useCallback(
        (p: Part) => {
            void persist(p, true);
        },
        [persist],
    );
    const newPart = React.useCallback(() => {
        if (!names.length) {
            navigate(2);
            return;
        }
        edit(blank);
    }, [names.length]);
    const changeQuery = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => search(e.target.value),
        [],
    );
    const toggleFavorites = React.useCallback(() => star(!fav), [fav]);
    const toggleGrid = React.useCallback(() => pref({ grid: !grid }), [pref, grid]);
    const togglePreview = React.useCallback(() => pref({ hide: !hide }), [pref, hide]);
    const closePreview = React.useCallback(() => pref({ hide: true }), [pref]);
    const copySelected = React.useCallback(() => edit(duplicatePart(item)), [item]);
    const editSelected = React.useCallback(() => edit(item), [item]);
    const toggleFavorite = React.useCallback(() => {
        if (item) {
            const updated = { ...item, favorite: !item.favorite };
            void persist(updated, false);
        }
    }, [item, persist]);
    const changeFilters = React.useMemo(
        () =>
            options.map(
                (_, index) => (value: string | null) =>
                    filter((old) => old.map((prev, i) => (i === index ? (value ?? "") : prev))),
            ),
        [],
    );
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            select(Number(e.currentTarget.value));
            pref({ hide: false });
        },
        [pref],
    );
    const openPart = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            edit(parts.find((row) => row.id === Number(e.currentTarget.value)) ?? null);
        },
        [parts],
    );

    const actions = (
        <Stack gap="xs">
            <Button variant="default" disabled={busy || !!draft || editing} onClick={createLibrary}>
                {t(
                    "Create in an empty folder",
                    "Создать в пустой папке",
                    "Створити в порожній папці",
                )}
            </Button>
            <Button
                variant="default"
                disabled={busy || !!draft || editing}
                onClick={existingLibrary}
            >
                {t("Open existing library", "Открыть библиотеку", "Відкрити бібліотеку")}
            </Button>
        </Stack>
    );
    return (
        <MantineProvider theme={theme(accent)} forceColorScheme={dark ? "dark" : "light"}>
            <Modal
                centered
                opened={welcome}
                onClose={enterDemo}
                withCloseButton={false}
                closeOnEscape={false}
                closeOnClickOutside={false}
                title="DIYCat"
            >
                <Stack>
                    <SegmentedControl
                        fullWidth
                        value={lang}
                        onChange={setLanguage}
                        data={languages}
                    />
                    <b>{t("Local library", "Локальная библиотека", "Локальна бібліотека")}</b>
                    {t(
                        "Choose a folder on this Mac for your catalog and photos.",
                        "Выберите папку на Mac для каталога и фотографий.",
                        "Виберіть папку на Mac для каталогу та фотографій.",
                    )}
                    {actions}
                    <Backup t={t} disabled={busy || !!draft || editing} connected={!!connected} />
                    <Button disabled={busy} variant="default" onClick={enterDemo}>
                        {t(
                            "Explore demo · changes are temporary",
                            "Демо без сохранения",
                            "Демо без збереження",
                        )}
                    </Button>
                </Stack>
            </Modal>
            <Modal
                centered
                opened={!!error}
                onClose={clearError}
                title={t("Operation failed", "Ошибка", "Помилка")}
            >
                <p role="alert">{error}</p>
            </Modal>
            {busy && <output className="pending">DIYCat…</output>}
            <div
                inert={busy || welcome}
                className={"shell" + (compact ? " compact" : "")}
                lang={lang}
            >
                <nav>
                    <div className="brand">
                        <img src="/cat.png" alt="" />
                        <b>DIYCat</b>
                    </div>
                    <div className="toggle">
                        <Tool
                            icon={compact ? ChevronRight : ChevronLeft}
                            label={
                                compact
                                    ? t("Expand", "Развернуть", "Розгорнути")
                                    : t("Collapse", "Свернуть", "Згорнути")
                            }
                            click={toggleNav}
                        />
                    </div>
                    {nav.map((Icon, i) => (
                        <button
                            key={labels[i]}
                            disabled={editing || !!draft}
                            value={i}
                            data-on={page === i}
                            title={labels[i]}
                            aria-label={labels[i]}
                            onClick={go}
                        >
                            <Icon size={19} />
                            <span>{labels[i]}</span>
                        </button>
                    ))}
                    <div className="spacer" />
                    <small>
                        {connected
                            ? t("Local library", "Локальная библиотека", "Локальна бібліотека")
                            : t("Demo · session only", "Демо · до выхода", "Демо · до виходу")}
                    </small>
                    <button onClick={openSettings} title={appearance} aria-label={appearance}>
                        <Settings size={19} />
                        <span>{appearance}</span>
                    </button>
                </nav>
                <Modal opened={settings} onClose={closeSettings} title={appearance} centered>
                    <Stack>
                        <SegmentedControl
                            fullWidth
                            value={lang}
                            onChange={setLanguage}
                            data={languages}
                        />
                        <Switch
                            label={t("Dark mode", "Тёмная тема", "Темна тема")}
                            checked={dark}
                            onChange={setDark}
                        />
                        <ColorInput
                            label={t("Accent color", "Цвет акцента", "Колір акценту")}
                            defaultValue={accent}
                            onChange={setAccent}

                            swatches={swatches}

                            leftSection={paletteIcon}
                        />
                        {desktop && (
                            <>
                                <b>{t("Library", "Библиотека", "Бібліотека")}</b>
                                <p>{path || t("Demo", "Демо", "Демо")}</p>
                                {actions}
                                <Backup
                                    t={t}
                                    disabled={busy || !!draft || editing}
                                    connected={!!connected}
                                />
                            </>
                        )}
                    </Stack>
                </Modal>
                {page === 8 ? (
                    <Exchange
                        key={connected}
                        uuid={connected}
                        parts={parts}
                        t={t}
                        selected={item?.id}
                        editing={markEditing}
                        refresh={refreshCatalog}
                    />
                ) : page !== 1 ? (
                    <Workspace
                        demoMode={!connected}
                        t={t}
                        entries={entries}
                        parts={parts}
                        labels={labels}
                        page={page}
                        navigate={navigate}
                        save={saveEntry}
                        editing={markEditing}
                    />
                ) : draft ? (
                    <ScrollArea className="catalogScroll">
                        <Editor
                            entries={entries}
                            demoMode={!connected}
                            categories={choices[0]}
                            fields={definitions}
                            rules={rules}
                            t={t}
                            part={draft}
                            cancel={cancelEdit}
                            save={savePart}
                        />
                    </ScrollArea>
                ) : (
                    <>
                        <ScrollArea className="catalogScroll">
                            <main>
                                <Group justify="space-between">
                                    <h1>
                                        {title} <small>{list.length}</small>
                                    </h1>
                                    <Button leftSection={plusIcon} onClick={newPart}>
                                        {names.length
                                            ? t("Add component", "Добавить", "Додати")
                                            : t("Categories", "Категории", "Категорії")}
                                    </Button>
                                </Group>
                                <div className="summary">
                                    {[
                                        parts.filter((p) => p.active).length,
                                        parts.filter((p) => p.stock > 0 && p.stock < 5).length,
                                        parts.filter((p) => !p.stock).length,
                                    ].map((n, i) => (
                                        <span key={summaryLabels[i]}>
                                            {n} {tr(summaryLabels[i]).toLowerCase()}
                                        </span>
                                    ))}
                                </div>
                                <Group gap="xs" wrap="nowrap">
                                    <TextInput
                                        ref={input}
                                        flex={1}
                                        leftSection={searchIcon}
                                        rightSection="⌘K"
                                        placeholder={t(
                                            "Search components…",
                                            "Поиск компонентов…",
                                            "Пошук компонентів…",
                                        )}
                                        value={q}
                                        onChange={changeQuery}
                                    />
                                    <Tool
                                        icon={PawPrint}
                                        label={favorite}
                                        on={fav}
                                        click={toggleFavorites}
                                    />
                                    <Tool
                                        icon={grid ? List : LayoutGrid}
                                        label={t("Switch view", "Сменить вид", "Змінити вигляд")}
                                        click={toggleGrid}
                                    />
                                    <Tool
                                        icon={PanelRight}
                                        on={!hide}
                                        label={t("Quick view", "Просмотр", "Перегляд")}
                                        click={togglePreview}
                                    />
                                </Group>
                                <div className="filters">
                                    {choices.map((opts, i) => (
                                        <Select
                                            key={filterLabels[i]}
                                            aria-label={filterLabels[i]}
                                            placeholder={filterLabels[i]}
                                            clearable
                                            value={filters[i] || null}
                                            data={opts}
                                            onChange={changeFilters[i]}
                                        />
                                    ))}
                                </div>
                                {!list.length ? (
                                    <Stack align="center" mt="xl">
                                        {!names.length
                                            ? t(
                                                  "Create a category first",
                                                  "Сначала создайте категорию",
                                                  "Спочатку створіть категорію",
                                              )
                                            : !parts.length
                                              ? t(
                                                    "Add your first component",
                                                    "Добавьте первый компонент",
                                                    "Додайте перший компонент",
                                                )
                                              : t(
                                                    "No matches",
                                                    "Ничего не найдено",
                                                    "Нічого не знайдено",
                                                )}
                                        <Button
                                            hidden={!parts.length}
                                            variant="default"
                                            onClick={reset}
                                        >
                                            {t(
                                                "Clear filters",
                                                "Сбросить фильтры",
                                                "Скинути фільтри",
                                            )}
                                        </Button>
                                    </Stack>
                                ) : (
                                    <section className={grid ? "grid" : "rows"}>
                                        {!grid && (
                                            <div className="columns">
                                                <span>
                                                    {t("Component", "Компонент", "Компонент")}
                                                </span>
                                                <span>{category}</span>
                                                <span>{stock}</span>
                                                <span>{location}</span>
                                            </div>
                                        )}
                                        {list.map((p) => (
                                            <button
                                                key={p.id}
                                                data-on={p === item}
                                                value={p.id}
                                                onClick={choose}
                                                onDoubleClick={openPart}
                                            >
                                                <div className="identity">
                                                    <Photo p={p} />
                                                    <div>
                                                        <b>
                                                            {p.name} {p.favorite ? "★" : ""}
                                                        </b>
                                                        <small>{p.maker}</small>
                                                    </div>
                                                </div>
                                                <span>
                                                    {connected ? p.category : tr(p.category)}
                                                </span>
                                                <b>{p.stock}</b>
                                                <span>{p.location}</span>
                                            </button>
                                        ))}
                                    </section>
                                )}
                            </main>
                        </ScrollArea>
                        {!hide && item && (
                            <ScrollArea className="inspectionScroll">
                                <aside>
                                    <Group justify="space-between">
                                        <b>{t("Quick view", "Просмотр", "Перегляд")}</b>
                                        <Group gap="xs">
                                            <Tool
                                                icon={Copy}
                                                label={t(
                                                    "Duplicate component",
                                                    "Копировать компонент",
                                                    "Копіювати компонент",
                                                )}
                                                click={copySelected}
                                            />
                                            <Tool
                                                label={t("Close", "Закрыть", "Закрити")}
                                                icon={X}
                                                click={closePreview}
                                            />
                                        </Group>
                                    </Group>
                                    <div className="paper">
                                        <Photo p={item} thumbnail={false} />
                                        <div className="paw">
                                            <Tool
                                                icon={PawPrint}
                                                on={item.favorite}
                                                label={favorite}
                                                click={toggleFavorite}
                                            />
                                        </div>
                                    </div>
                                    <h2>{item.name}</h2>
                                    <small>
                                        {tr(item.active ? "Active" : "Inactive")} ·{" "}
                                        {tr(item.status)}
                                    </small>
                                    <Group justify="space-between" my="md">
                                        <b>
                                            {stock} · {item.stock}
                                        </b>
                                        <b>
                                            {location} · {item.location || "—"}
                                        </b>
                                    </Group>
                                    <div>
                                        <dl>
                                            {Object.entries({
                                                [t("Manufacturer", "Производитель", "Виробник")]:
                                                    item.maker,
                                                [t("Power supply", "Питание", "Живлення")]:
                                                    item.power,
                                                ...specs,
                                                [t("Interface", "Интерфейс", "Інтерфейс")]:
                                                    item.interfaces.join(", "),
                                            })
                                                .filter(([, v]) => v)
                                                .map(([k, v]) => (
                                                    <div key={k}>
                                                        <dt>{connected ? k : tr(k)}</dt>
                                                        <dd>{v}</dd>
                                                    </div>
                                                ))}
                                        </dl>
                                        {/^[A-Z]-\d+$/.test(item.location) && (
                                            <details open>
                                                <summary>
                                                    {t("Cabinet", "Органайзер", "Органайзер")}{" "}
                                                    {item.location[0]}
                                                </summary>
                                                <div className="bins">
                                                    {cells.map((cell) => (
                                                        <div
                                                            key={cell}
                                                            data-on={
                                                                cell ===
                                                                Number(item.location.slice(2))
                                                            }
                                                        >
                                                            {String(cell).padStart(2, "0")}
                                                        </div>
                                                    ))}
                                                </div>
                                            </details>
                                        )}
                                        <p>{item.description}</p>
                                    </div>
                                    <div className="spacer" />
                                    <Button
                                        variant="default"
                                        leftSection={editIcon}
                                        onClick={editSelected}
                                    >
                                        {t("Edit component", "Редактировать", "Редагувати")}
                                    </Button>
                                </aside>
                            </ScrollArea>
                        )}
                    </>
                )}
            </div>
        </MantineProvider>
    );
}
const root = createRoot(document.getElementById("root")!);
async function start() {
    const initial = await loadPreferences();
    let library: Library | null = null;
    let problem = "";
    if (desktop) {
        try {
            library = await openLibrary();
        } catch (e) {
            problem = String(e);
        }
    }
    root.render(<App initial={initial} library={library} problem={problem} />);
}
void start().catch((e: unknown) =>
    root.render(
        <main role="alert">
            <h1>DIYCat</h1>
            <p>Check ~/.config/diycat/diycat.toml and restart DIYCat.</p>
            <p>{String(e)}</p>
        </main>,
    ),
);
