import {
    Button,
    Group,
    MantineProvider,
    Modal,
    ScrollArea,
    Select,
    Stack,
    TextInput,
} from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { invoke } from "@tauri-apps/api/core";
import {
    ArrowDown,
    ArrowUp,
    Boxes,
    ChevronLeft,
    ChevronRight,
    Copy,
    Folder,
    House,
    LayoutGrid,
    List,
    Microchip,
    Notebook,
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
import {
    blank,
    categories,
    demo,
    duplicatePart,
    fields,
    matches,
    type Part,
    sortCards,
} from "./catalog";
import { Details } from "./Details";
import { Editor } from "./Editor";
import { errorMessage } from "./errors";
import { Exchange } from "./Exchange";
import {
    applyMovement,
    categoryKey,
    categoryLabel,
    type CategoryMove,
    categoryPaths,
    type Entry,
    localFields,
    preferred,
    siblingConflict,
    statusOptions,
} from "./ledger";
import { Pager } from "./Pager";
import { Appearance, EmptyPanel, PreferencesPage } from "./Preferences";
import { removeDemo, type Review, reviewRemoval } from "./removal";
import { type AskRemoval, RemovalDialog, RemoveButton } from "./RemovalDialog";
import { inheritedRules, previewFields } from "./specs";
import { Stage, stageName } from "./Stage";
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

const plusIcon = <Plus size={17} />;
const searchIcon = <Search size={17} />;
const editIcon = <PenLine size={16} />;
const languages = [
    { label: "English", value: "en" },
    { label: "Русский", value: "ru" },
    { label: "Українська", value: "uk" },
];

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
        () => ({
            ...(!connected ? fields : {}),
            ...localFields(entries, connected ? parts : [], paths),
        }),
        [connected, entries, parts, paths],
    );
    const names = React.useMemo(() => Object.keys(definitions), [definitions]);
    const choices = React.useMemo(
        () =>
            options.map((opts, i) =>
                (i === 0
                    ? names
                    : i === 1
                      ? Array.from(
                            new Set([
                                ...statusOptions(entries, "components"),
                                ...parts.map((p) => p.status).filter(Boolean),
                            ]),
                        )
                      : opts
                ).map((value) => ({
                    value,
                    label:
                        i === 0
                            ? (categoryLabel(paths.get(value)) ??
                              (connected ? value : translate(t, value)))
                            : i === 1
                              ? stageName(entries, "components", value, t)
                              : translate(t, value),
                })),
            ),
        [t, names, connected, paths, entries, parts],
    );
    const tr = (s: string) => translate(t, s);

    const [id, select] = useState(0);
    const [q, search] = useState("");
    const [filters, filter] = useState(["", "", "", ""]);
    const [fav, star] = useState(false);
    const [generation, restart] = useState(0);
    const [pendingPage, requestPage] = useState<number | null>(null);
    const [review, setReview] = useState<Review | null>(null);
    const askRemoval = React.useCallback<AskRemoval>(
        (record) => setReview(reviewRemoval(record, entries, parts)),
        [entries, parts],
    );
    const cancelRemoval = React.useCallback(() => {
        if (!busy) {
            setReview(null);
        }
    }, [busy]);
    const confirmRemoval = React.useCallback(async () => {
        if (!review || busy || review.blocked) {
            return;
        }
        setBusy(true);
        try {
            const { kind, id: recordId, revision, stock } = review;
            const request = {
                kind,
                id: recordId,
                revision,
                balances: Object.fromEntries(stock.map((row) => [row.id, row.before])),
            };
            const updated = connected
                ? await invoke<Library>("remove_record", { uuid: connected, request })
                : removeDemo(review, entries, parts);
            setEntries(updated.entries);
            setParts(updated.parts);
            if (kind === "component") {
                select(updated.parts[0]?.id ?? 0);
            }
        } catch (e) {
            fail(String(e));
            if (connected) {
                const latest = await openLibrary().catch(() => null);
                if (latest?.uuid === connected && latest.path === path) {
                    refreshCatalog(latest);
                }
            }
        } finally {
            setReview(null);
            setBusy(false);
        }
    }, [review, busy, connected, entries, parts, path, refreshCatalog]);
    const [draft, edit] = useState<Part | null>(null);
    useEffect(() => {
        let active = true;
        let refocus = !document.hasFocus() && windowShown;
        const blur = () => {
            refocus = true;
        };
        const refresh = () => {
            if (!refocus) return;
            refocus = false;
            if (!connected || busy || draft || editing || review) {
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
        window.addEventListener("blur", blur);
        window.addEventListener("focus", refresh);
        return () => {
            active = false;
            window.removeEventListener("blur", blur);
            window.removeEventListener("focus", refresh);
        };
    }, [connected, path, busy, draft, editing, review]);
    const input = React.useRef<HTMLInputElement>(null);
    useHotkeys([["mod+k", () => input.current?.focus()]], []);
    const [sort, setSort] = useState("id");
    const [desc, setDesc] = useState(true);
    const [size, setSize] = useState(25);
    const sortOptions = React.useMemo(
        () => [
            { value: "id", label: "ID" },
            { value: "name", label: t("Name", "Название", "Назва") },
            { value: "stock", label: t("Stock", "Остаток", "Залишок") },
            { value: "status", label: t("Status", "Статус", "Статус") },
            { value: "active", label: t("Activity", "Активность", "Активність") },
        ],
        [t],
    );
    const orderBy = React.useCallback((field: string | null) => {
        if (field) {
            setSort(field);
            select(0);
        }
    }, []);
    const reverse = React.useCallback(() => {
        setDesc((old) => !old);
        select(0);
    }, []);
    const list = React.useMemo(
        () =>
            sortCards(
                parts.filter((p) => matches(p, q, filters, fav, paths.get(p.category))),
                sort,
                desc,
            ),
        [parts, q, filters, fav, paths, sort, desc],
    );
    const counts = React.useMemo(() => {
        const result = new Map<string, number>();
        for (const p of list) {
            result.set(p.status, (result.get(p.status) ?? 0) + 1);
        }
        return Array.from(result);
    }, [list]);
    const selectedIndex = Math.max(
        0,
        list.findIndex((p) => p.id === id),
    );
    const item = list[selectedIndex];
    const current = Math.floor(selectedIndex / size) + 1;
    const goToPage = React.useCallback(
        (value: number) => select(list[(value - 1) * size]?.id ?? 0),
        [list, size],
    );
    const specs = React.useMemo(() => {
        if (!item) {
            return {};
        }
        const schema = rules.get(item.category) ?? {};
        return previewFields(schema, item, t, preferred(entries, "separators"));
    }, [item, rules, t, entries]);
    const reset = React.useCallback(() => {
        search("");
        filter(["", "", "", ""]);
        star(false);
    }, []);
    const title = t("Components", "Компоненты", "Компоненти");
    const settingsTitle = t("Settings", "Настройки", "Налаштування");
    const location = t("Location", "Ячейка", "Комірка");
    const stock = t("Stock", "Остаток", "Залишок");
    const category = t("Category", "Категория", "Категорія");
    const favorite = t("Favorites", "Избранное", "Обране");
    const nav = [House, Microchip, Boxes, Folder, ShoppingCart, Receipt, Notebook] as const;
    const focusPart = React.useCallback(
        (value: number) => {
            reset();
            select(value);
            navigate(1);
        },
        [reset],
    );
    const labels = React.useMemo<string[] & { length: typeof nav.length }>(
        () => [
            t("Overview", "Обзор", "Огляд"),
            title,
            t("Categories", "Категории", "Категорії"),
            t("Projects", "Проекты", "Проєкти"),
            t("Purchases", "Закупки", "Закупівлі"),
            t("Expenses", "Расходы", "Витрати"),
            t("Notes", "Заметки", "Нотатки"),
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
    const stay = React.useCallback(() => requestPage(null), []);
    const leave = React.useCallback(() => {
        if (pendingPage !== null) {
            edit(null);
            markEditing(false);
            restart((v) => v + 1);
            setCardExchange(false);
            navigate(pendingPage);
            requestPage(null);
        }
    }, [pendingPage]);
    const [csvBusy, busyCsv] = useState(false);
    const [cardExchange, setCardExchange] = useState(false);
    const openCardCsv = React.useCallback(() => {
        setCardExchange(true);
        navigate(9);
    }, []);
    const go = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => {
            const to = Number(event.currentTarget.value);
            if (to === 9 && page === 9) return;
            if (draft || editing) {
                requestPage(to);
            } else {
                setCardExchange(false);
                navigate(to);
            }
        },
        [draft, editing, page],
    );
    const setLanguage = React.useCallback(
        (value: string | null) => value && pref({ lang: value }),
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
                      ? { ...p, id: parts.reduce((n, row) => Math.max(n, row.id + 1), 9) }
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
        [connected, parts, q, filters, fav, reset, paths],
    );
    const moveCategory = React.useCallback(
        async (move: CategoryMove) => {
            if (busy) {
                return;
            }
            const moving = entries.find((row) => row.id === move.source);
            if (moving && siblingConflict(entries, { ...moving, parent: move.parent })) {
                fail("categoryName");
                return;
            }
            if (!connected) {
                setEntries((old) =>
                    old.map((row) => {
                        const rank = move.siblings.indexOf(row.id);
                        return rank < 0
                            ? row
                            : { ...row, parent: move.parent, categoryOrder: rank + 1 };
                    }),
                );
                return;
            }
            setBusy(true);
            try {
                refreshCatalog(
                    await invoke<Library>("move_category", {
                        uuid: connected,
                        ...move,
                    }),
                );
            } catch (reason) {
                fail(String(reason));
                const latest = await openLibrary().catch(() => null);
                if (latest?.uuid === connected && latest.path === path) {
                    refreshCatalog(latest);
                }
            } finally {
                setBusy(false);
            }
        },
        [busy, connected, path, refreshCatalog, entries],
    );
    const saveNotes = React.useCallback(
        async (notes: Entry[]) => {
            if (busy) {
                return false;
            }
            setBusy(true);
            try {
                let next = entries.reduce((n, e) => Math.max(n, e.id + 1), 1);
                const saved = connected
                    ? await invoke<Entry[]>("save_notes", { uuid: connected, notes })
                    : notes.map((e) => ({
                          ...e,
                          name: e.name.trim(),
                          id: e.id === -1 ? next++ : e.id,
                          revision: e.revision + 1,
                      }));
                const byId = new Map(saved.map((e) => [e.id, e]));
                const added = saved.filter((_, i) => notes[i].id === -1);
                added.sort((a, b) => b.id - a.id);
                setEntries((old) => [...added, ...old.map((e) => byId.get(e.id) ?? e)]);
                return true;
            } catch (reason) {
                fail(String(reason));
                return false;
            } finally {
                setBusy(false);
            }
        },
        [busy, connected, entries],
    );
    const reorderNotes = React.useCallback(
        async (notes: Entry[]) => {
            if (busy) {
                return;
            }
            if (!connected) {
                setEntries((old) => [...notes, ...old.filter((row) => row.kind !== "note")]);
                return;
            }
            setBusy(true);
            try {
                refreshCatalog(
                    await invoke<Library>("reorder_notes", {
                        uuid: connected,
                        notes: notes.map((row) => [row.id, row.revision]),
                    }),
                );
            } catch (reason) {
                fail(String(reason));
                const latest = await openLibrary().catch(() => null);
                if (latest?.uuid === connected && latest.path === path) {
                    refreshCatalog(latest);
                }
            } finally {
                setBusy(false);
            }
        },
        [busy, connected, path, refreshCatalog],
    );
    const saveEntry = React.useCallback(
        async (entry: Entry) => {
            const prior = entries.find((e) => e.id === entry.id);
            if (entry.kind === "category" && siblingConflict(entries, entry)) {
                fail("categoryName");
                return false;
            }
            const adjusted = applyMovement(parts, prior, entry, entries);
            if (adjusted !== parts && adjusted.some((p) => p.stock < 0)) {
                fail("stock");
                return false;
            }
            setBusy(true);
            try {
                const saved = connected
                    ? await writeEntry(connected, entry)
                    : {
                          ...entry,
                          name: entry.name.trim(),
                          id: prior?.id ?? entries.reduce((n, row) => Math.max(n, row.id + 1), 1),
                          revision: entry.revision + 1,
                      };
                if (!connected && saved.kind === "category" && prior?.name !== saved.name) {
                    delete saved.categoryKey;
                    const used = new Set(Object.keys(definitions).map((k) => k.toLowerCase()));
                    if (used.has(saved.name.toLowerCase())) {
                        saved.categoryKey = saved.name + " [#" + saved.id + "]";
                        while (used.has(saved.categoryKey.toLowerCase())) saved.categoryKey += "#";
                    }
                }
                setEntries((old) =>
                    prior ? old.map((row) => (row.id === saved.id ? saved : row)) : [saved, ...old],
                );
                if (prior?.kind === "category" && Object.keys(entry.fieldRenames ?? {}).length) {
                    const latest = connected ? await openLibrary() : null;
                    if (latest?.uuid === connected) {
                        refreshCatalog(latest);
                    } else if (!connected) {
                        const rename = (map: Record<string, string>) =>
                            Object.fromEntries(
                                Object.entries(map).map(([key, value]) => [
                                    Object.hasOwn(entry.fieldRenames, key)
                                        ? entry.fieldRenames[key]
                                        : key,
                                    value,
                                ]),
                            );
                        setParts(
                            adjusted.map((part) => {
                                if (!paths.get(part.category)?.some((row) => row.id === prior.id)) {
                                    return part;
                                }
                                return {
                                    ...part,
                                    category:
                                        part.category === categoryKey(prior)
                                            ? categoryKey(saved)
                                            : part.category,
                                    values: rename(part.values),
                                    units: rename(part.units),
                                    signBefore: rename(part.signBefore),
                                    signAfter: rename(part.signAfter),
                                };
                            }),
                        );
                        setEntries((old) =>
                            old.map((row) =>
                                row.id === saved.id ? { ...row, fieldRenames: {} } : row,
                            ),
                        );
                    }
                } else if (prior?.kind === "category" && prior.name !== saved.name) {
                    setParts(
                        adjusted.map((row) =>
                            row.category === categoryKey(prior)
                                ? {
                                      ...row,
                                      category: categoryKey(saved),
                                      revision: row.revision + 1,
                                  }
                                : row,
                        ),
                    );
                    filter((old) =>
                        old.map((value, i) =>
                            i === 0 && value === categoryKey(prior) ? categoryKey(saved) : value,
                        ),
                    );
                } else {
                    setParts(adjusted);
                }
                return true;
            } catch (e) {
                fail(String(e));
                return false;
            } finally {
                setBusy(false);
            }
        },
        [connected, entries, parts, definitions, refreshCatalog, paths],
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
        edit({ ...blank, status: preferred(entries, "components") });
    }, [names.length, entries]);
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

    const actions = React.useMemo(
        () => (
            <Stack gap="xs">
                <Button
                    variant="default"
                    disabled={busy || !!draft || editing}
                    onClick={createLibrary}
                >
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
        ),
        [t, busy, draft, editing, createLibrary, existingLibrary],
    );
    const language = React.useMemo(
        () => (
            <Select
                aria-label={t("Language", "Язык", "Мова")}
                allowDeselect={false}
                data={languages}
                value={lang}
                onChange={setLanguage}
            />
        ),
        [lang, setLanguage, t],
    );
    const appearance = React.useMemo(() => theme(accent), [accent]);
    return (
        <MantineProvider theme={appearance} forceColorScheme={dark ? "dark" : "light"}>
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
                    {language}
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
                <p role="alert">{errorMessage(error, t)}</p>
            </Modal>
            {review && (
                <RemovalDialog
                    t={t}
                    review={review}
                    cancel={cancelRemoval}
                    confirm={confirmRemoval}
                    busy={busy}
                />
            )}
            {busy && <output className="pending">DIYCat…</output>}
            <div
                inert={busy || welcome}
                className={"shell" + (compact ? " compact" : "")}
                lang={lang}
            >
                <nav className="sidebar">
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
                            disabled={csvBusy}
                            value={i}
                            data-on={page === i}
                            aria-current={page === i ? "page" : undefined}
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
                    <button
                        value={9}
                        onClick={go}
                        data-on={page === 9}
                        disabled={csvBusy}
                        aria-current={page === 9 ? "page" : undefined}
                        title={settingsTitle}
                        aria-label={settingsTitle}
                    >
                        <Settings size={19} />
                        <span>{settingsTitle}</span>
                    </button>
                    <Appearance t={t} dark={dark} accent={accent} pref={pref} />
                </nav>
                <Modal
                    opened={pendingPage !== null}
                    onClose={stay}
                    centered
                    title={t("Unsaved draft", "Несохранённый черновик", "Незбережена чернетка")}
                >
                    <Stack>
                        <p>
                            {t(
                                "Leave the editor and discard this draft?",
                                "Выйти из редактора и удалить черновик?",
                                "Вийти з редактора й видалити чернетку?",
                            )}
                        </p>
                        <Group justify="end">
                            <Button variant="default" onClick={leave}>
                                {t("Discard draft", "Выйти без сохранения", "Вийти без збереження")}
                            </Button>
                            <Button data-autofocus onClick={stay}>
                                {t(
                                    "Keep editing",
                                    "Продолжить редактирование",
                                    "Продовжити редагування",
                                )}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
                {page === 9 ? (
                    <PreferencesPage
                        prefs={prefs}
                        pref={pref}
                        parts={parts}
                        key={generation}
                        title={settingsTitle}
                        t={t}
                        path={path}
                        connected={connected}
                        actions={actions}
                        entries={entries}
                        save={saveEntry}
                        editing={markEditing}
                        language={language}
                        locked={editing || csvBusy}
                        initialCsv={cardExchange}
                        exchange={
                            <Exchange
                                paths={paths}
                                key={connected}
                                uuid={connected}
                                parts={parts}
                                t={t}
                                initialMode={cardExchange ? "card" : "products"}
                                selected={item?.id}
                                editing={busyCsv}
                                refresh={refreshCatalog}
                            />
                        }
                    />
                ) : page !== 1 ? (
                    <Workspace
                        prefs={prefs}
                        focusPart={focusPart}
                        paths={paths}
                        moveCategory={moveCategory}
                        saveNotes={saveNotes}
                        reorderNotes={reorderNotes}
                        askRemoval={askRemoval}
                        key={page + "-" + generation}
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
                            parts={parts}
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
                                    {parts.length > 0 && (
                                        <Button leftSection={plusIcon} onClick={newPart}>
                                            {names.length
                                                ? t("Add component", "Добавить", "Додати")
                                                : t("Categories", "Категории", "Категорії")}
                                        </Button>
                                    )}
                                </Group>
                                {parts.length > 0 && (
                                    <>
                                        <div className="summary">
                                            {[
                                                list.filter((p) => p.active).length,
                                                list.filter((p) => p.stock > 0 && p.stock < 5)
                                                    .length,
                                                list.filter((p) => !p.stock).length,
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
                                                label={t(
                                                    "Switch view",
                                                    "Сменить вид",
                                                    "Змінити вигляд",
                                                )}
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
                                                    searchable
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
                                        <Group gap="xs" mb="sm">
                                            <Select
                                                aria-label={t(
                                                    "Sort by",
                                                    "Сортировать по",
                                                    "Сортувати за",
                                                )}
                                                data={sortOptions}
                                                value={sort}
                                                onChange={orderBy}
                                                allowDeselect={false}
                                                w={145}
                                            />
                                            <Tool
                                                icon={desc ? ArrowDown : ArrowUp}
                                                label={t(
                                                    "Reverse order",
                                                    "Обратный порядок",
                                                    "Зворотний порядок",
                                                )}
                                                click={reverse}
                                            />
                                            {counts.map(([key, n]) => (
                                                <small key={key}>
                                                    <Stage
                                                        entries={entries}
                                                        kind="components"
                                                        value={key}
                                                        t={t}
                                                    />{" "}
                                                    · {n}
                                                </small>
                                            ))}
                                            <Button variant="default" onClick={reset}>
                                                {t(
                                                    "Clear filters",
                                                    "Сбросить фильтры",
                                                    "Скинути фільтри",
                                                )}
                                            </Button>
                                        </Group>
                                    </>
                                )}
                                {!parts.length ? (
                                    <EmptyPanel
                                        t={t}
                                        page={1}
                                        hasCategory={!!names.length}
                                        action={newPart}
                                    />
                                ) : !list.length ? (
                                    <Stack align="center" mt="xl">
                                        {t("No matches", "Ничего не найдено", "Нічого не знайдено")}
                                        <Button variant="default" onClick={reset}>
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
                                        {list
                                            .slice((current - 1) * size, current * size)
                                            .map((p) => (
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
                                                        {categoryLabel(paths.get(p.category)) ??
                                                            (connected
                                                                ? p.category
                                                                : tr(p.category))}
                                                    </span>
                                                    <b>{p.stock}</b>
                                                    <span>{p.location}</span>
                                                </button>
                                            ))}
                                    </section>
                                )}
                                <Pager
                                    count={list.length}
                                    size={size}
                                    page={current}
                                    go={goToPage}
                                    resize={setSize}
                                    t={t}
                                />
                            </main>
                        </ScrollArea>
                        {!hide && item && (
                            <ScrollArea className="inspectionScroll">
                                <aside>
                                    <Group justify="space-between">
                                        <b>{t("Quick view", "Просмотр", "Перегляд")}</b>
                                        <Group gap="xs">
                                            <Details
                                                key={item.id}
                                                part={item}
                                                entries={entries}
                                                t={t}
                                            />
                                            <RemoveButton t={t} record={item} ask={askRemoval} />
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
                                        <Stage
                                            entries={entries}
                                            kind="components"
                                            value={item.status}
                                            t={t}
                                        />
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
                                    {connected && (
                                        <Button variant="default" onClick={openCardCsv}>
                                            {t("Card CSV", "CSV карточки", "CSV картки")}
                                        </Button>
                                    )}
                                </aside>
                            </ScrollArea>
                        )}
                    </>
                )}
            </div>
        </MantineProvider>
    );
}
let windowShown = false;

function InitialView({ children }: { children: React.ReactNode }) {
    React.useLayoutEffect(() => {
        if (!desktop || windowShown) return;
        let frame = 0;
        const cancel = () => {
            clearTimeout(timeout);
            cancelAnimationFrame(frame);
        };
        const reveal = () => {
            cancel();
            // Hidden WebKit windows may suspend animation frames. Flush layout on that path.
            document.documentElement.getBoundingClientRect();
            void invoke("show_ready_window").then(() => {
                windowShown = true;
            });
        };
        const timeout = window.setTimeout(reveal, 250);
        frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(reveal);
        });
        return cancel;
    }, []);
    return children;
}

const root = createRoot(document.getElementById("root")!);
async function start() {
    const [initial, result] = await Promise.all([
        loadPreferences(),
        desktop
            ? openLibrary().then(
                  (library) => ({ library, problem: "" }),
                  (error: unknown) => ({ library: null, problem: String(error) }),
              )
            : { library: null, problem: "" },
    ]);
    root.render(
        <InitialView>
            <App initial={initial} {...result} />
        </InitialView>,
    );
}
void start().catch((reason: unknown) => {
    const lang = navigator.language.split("-")[0];
    const t: Translate = (en, ru, uk) => (lang === "ru" ? ru : lang === "uk" ? uk : en);
    root.render(
        <InitialView>
            <main role="alert">
                <h1>DIYCat</h1>
                <p>{errorMessage(typeof reason === "string" ? reason : "settings", t)}</p>
            </main>
        </InitialView>,
    );
});
