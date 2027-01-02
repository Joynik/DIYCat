import { Button, Group, Select } from "@mantine/core";
import { ArrowDown, ArrowUp, Copy, FileSpreadsheet, PawPrint, PenLine } from "lucide-react";
import * as React from "react";

import {
    BrowseHeader,
    BrowseTools,
    Inspector,
    NoMatches,
    PageTitle,
    Reading,
    RecordButton,
    Results,
    ScopeBar,
    type ViewProps,
} from "./Browse";
import { duplicatePart, matches, type Part, sortCards } from "./catalog";
import { Details } from "./Details";
import { EmptyPage } from "./EmptyPage";
import { type Entry, preferred, statusOptions } from "./ledger";
import { BinLocation } from "./Organizer";
import { binMatch } from "./organizers";
import { Pager } from "./Pager";
import { type AskRemoval, RemoveButton } from "./RemovalDialog";
import { previewFields } from "./specs";
import type { Rules } from "./specs";
import { Stage } from "./Stage";
import { Photo, Tool, type Translate, translate } from "./ui";

const pen = <PenLine size={16} />;
export function useCatalog(parts: Part[], paths: Map<string, Entry[]>, connected: boolean) {
    const [id, select] = React.useState(0);
    const [q, search] = React.useState("");
    const [filters, filter] = React.useState(["", "", "", ""]);
    const [fav, star] = React.useState(false);
    const [sort, setSort] = React.useState("id");
    const [desc, setDesc] = React.useState(connected);
    const [size, setSize] = React.useState(25);
    const list = React.useMemo(
        () =>
            sortCards(
                parts.filter((p) => matches(p, q, filters, fav, paths.get(p.category))),
                sort,
                desc,
            ),
        [parts, q, filters, fav, paths, sort, desc],
    );
    const selectedIndex = Math.max(
        0,
        list.findIndex((p) => p.id === id),
    );
    const item = list[selectedIndex];
    const reset = React.useCallback(() => {
        search("");
        filter(["", "", "", ""]);
        star(false);
    }, []);
    return React.useMemo(
        () => ({
            list,
            item,
            selectedIndex,
            select,
            sort,
            setSort,
            desc,
            setDesc,
            size,
            setSize,
            q,
            search,
            fav,
            star,
            filters,
            filter,
            reset,
        }),
        [list, item, selectedIndex, sort, desc, size, q, filters, fav, reset],
    );
}
type Props = ViewProps & {
    browse: ReturnType<typeof useCatalog>;
    title: string;
    parts: Part[];
    entries: Entry[];
    connected: string;
    paths: Map<string, Entry[]>;
    rules: Map<string, Rules>;
    choices: { label: string; value: string }[][];
    edit: (part: Part | null) => void;
    persist: (part: Part, editor: boolean) => Promise<void>;
    askRemoval: AskRemoval;
    newPart: () => void;
    openProducts: () => void;
    openCardCsv: () => void;
};
function level(n: number) {
    return n > 4 ? "good" : n ? "low" : "empty";
}
function Stock({ amount, t }: { amount: number; t: Translate }) {
    return (
        <span className="badge" data-tone={level(amount)}>
            {amount} {t("pcs", "шт.", "шт.")}
        </span>
    );
}
export function Catalog({
    browse,
    title,
    parts,
    entries,
    connected,
    paths,
    rules,
    choices,
    prefs,
    pref,
    t,
    edit,
    persist,
    askRemoval,
    newPart,
    openProducts,
    openCardCsv,
}: Props) {
    const {
        list,
        item,
        selectedIndex,
        select,
        sort,
        setSort,
        desc,
        setDesc,
        size,
        setSize,
        q,
        search,
        fav,
        star,
        filters,
        filter,
        reset,
    } = browse;
    const { grid, hide } = prefs;
    const tr = (s: string) => translate(t, s);
    const names = choices[0];
    const counts = React.useMemo(() => {
        const totals = new Map(statusOptions(entries, "components").map((key) => [key, 0]));
        for (const part of list) {
            if (part.status) {
                totals.set(part.status, (totals.get(part.status) ?? 0) + 1);
            }
        }
        return Array.from(totals);
    }, [entries, list]);
    const scopes = React.useMemo(() => {
        const rest = filters.slice(0, 3);
        const values = filters[3]
            ? parts.filter((p) => matches(p, q, rest, fav, paths.get(p.category)))
            : list;
        const empty = values.filter((p) => !p.stock).length,
            low = values.filter((p) => p.stock > 0 && p.stock < 5).length;
        return [
            { key: "", label: t("All", "Все", "Усі"), count: values.length },
            {
                key: "Healthy",
                tone: "good",
                label: t("In stock", "В норме", "У нормі"),
                count: values.length - empty - low,
            },
            { key: "Low stock", tone: "low", label: t("Low", "Мало", "Мало"), count: low },
            {
                key: "Out of stock",
                tone: "empty",
                label: t("Out of stock", "Нет в наличии", "Немає в наявності"),
                count: empty,
            },
        ];
    }, [filters, list, parts, paths, q, fav, t]);

    const location = t("Location", "Ячейка", "Комірка");
    const stock = t("Stock", "Остаток", "Залишок");
    const category = t("Category", "Категория", "Категорія");
    const favorite = t("Favorites", "Избранное", "Обране");
    const filterLabels = [
        category,
        t("Status", "Статус", "Статус"),
        t("Activity", "Активность", "Активність"),
        stock,
    ];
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
    const orderBy = React.useCallback(
        (field: string | null) => {
            if (field) {
                setSort(field);
                select(0);
            }
        },
        [select, setSort],
    );
    const reverse = React.useCallback(() => {
        setDesc((old) => !old);
        select(0);
    }, [select, setDesc]);
    const current = Math.floor(selectedIndex / size) + 1;
    const goToPage = React.useCallback(
        (value: number) => select(list[(value - 1) * size]?.id ?? 0),
        [list, size, select],
    );
    const [peeked, showPeek] = React.useState<number | null>(null);
    const peekTimer = React.useRef<number | undefined>(undefined);
    const peek = React.useCallback((id: number | null) => {
        window.clearTimeout(peekTimer.current);
        if (id === null) {
            showPeek(null);
            return;
        }
        peekTimer.current = window.setTimeout(() => showPeek(id), 350);
    }, []);
    React.useEffect(() => {
        const dismiss = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                peek(null);
            }
        };
        document.addEventListener("keydown", dismiss);
        return () => {
            window.clearTimeout(peekTimer.current);
            document.removeEventListener("keydown", dismiss);
        };
    }, [peek]);
    const preview =
        hide || peeked === null || peeked === item?.id
            ? undefined
            : list.find((p) => p.id === peeked);
    const shown = preview ?? item;
    const isBin = shown && binMatch(entries, shown.location);
    const specs = React.useMemo(() => {
        if (!shown) {
            return {};
        }
        const schema = rules.get(shown.category) ?? {};
        return previewFields(schema, shown, t, preferred(entries, "separators"));
    }, [shown, rules, t, entries]);
    const changeQuery = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => search(e.target.value),
        [search],
    );
    const toggleFavorites = React.useCallback(() => star(!fav), [fav, star]);
    const copySelected = React.useCallback(() => edit(duplicatePart(item)), [item, edit]);
    const editSelected = React.useCallback(() => edit(item), [item, edit]);
    const toggleFavorite = React.useCallback(() => {
        if (item) {
            const updated = { ...item, favorite: !item.favorite };
            void persist(updated, false);
        }
    }, [item, persist]);
    const changeFilters = React.useMemo(
        () =>
            choices.map(
                (_, index) => (value: string | null) =>
                    filter((old) => old.map((prev, i) => (i === index ? (value ?? "") : prev))),
            ),
        [choices, filter],
    );
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => {
            select(Number(e.currentTarget.value));
        },
        [select],
    );
    const openPart = React.useCallback(
        (e: React.SyntheticEvent<HTMLButtonElement>) => {
            edit(parts.find((row) => row.id === Number(e.currentTarget.value)) ?? null);
        },
        [parts, edit],
    );

    const headers = React.useMemo(
        () => [t("Component", "Компонент", "Компонент"), category, stock, location],
        [t, category, stock, location],
    );
    const closeInspector = React.useCallback(() => pref({ hide: true }), [pref]);
    if (!parts.length) {
        return (
            <EmptyPage t={t} title={title} page={1} hasCategory={!!names.length} action={newPart} />
        );
    }
    const describe = (p: Part) =>
        paths.get(p.category)?.at(-1)?.name ?? (connected ? p.category : tr(p.category));
    const units = list.reduce((sum, p) => sum + p.stock, 0);
    const rows = list.slice((current - 1) * size, current * size);
    return (
        <main className="browse">
            <BrowseHeader>
                <PageTitle
                    title={title}
                    count={list.length}
                    create={newPart}
                    label={
                        names.length
                            ? t("Add component", "Добавить компонент", "Додати компонент")
                            : t("Categories", "Категории", "Категорії")
                    }
                />

                <BrowseTools
                    prefs={prefs}
                    pref={pref}
                    t={t}
                    query={q}
                    change={changeQuery}
                    active={filters.some(Boolean)}
                    hint={t(
                        "Name, model or location",
                        "Название, модель, ячейка",
                        "Назва, модель, комірка",
                    )}
                    starred={fav}
                    toggleStar={toggleFavorites}
                >
                    <div className="filters">
                        {choices.map((opts, i) => (
                            <Select
                                searchable
                                label={filterLabels[i]}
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
                            label={t("Sort by", "Сортировка", "Сортування")}
                            aria-label={t("Sort by", "Сортировать по", "Сортувати за")}
                            data={sortOptions}
                            value={sort}
                            onChange={orderBy}
                            allowDeselect={false}
                            w={145}
                        />
                        <Tool
                            icon={desc ? ArrowDown : ArrowUp}
                            label={t("Reverse order", "Обратный порядок", "Зворотний порядок")}
                            click={reverse}
                        />
                        {counts.map(([key, n]) => (
                            <small key={key}>
                                <Stage entries={entries} kind="components" value={key} t={t} /> ·{" "}
                                {n}
                            </small>
                        ))}
                        {connected && (
                            <Button variant="default" onClick={openProducts}>
                                CSV · {title}
                            </Button>
                        )}
                        <Button variant="default" onClick={reset}>
                            {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
                        </Button>
                    </Group>
                </BrowseTools>
                <ScopeBar options={scopes} value={filters[3]} change={changeFilters[3]} />
            </BrowseHeader>
            <div className="splitPane">
                {!list.length ? (
                    <NoMatches reset={reset} t={t} />
                ) : (
                    <Results grid={grid} headers={headers}>
                        {rows.map((p) => (
                            <RecordButton
                                key={p.id}
                                id={p.id}
                                selected={p === item}
                                choose={choose}
                                peek={hide ? undefined : peek}
                                open={openPart}
                            >
                                <div className="identity">
                                    <div className="art">
                                        <Photo p={p} />
                                    </div>
                                    <div>
                                        <b>
                                            {p.name}
                                            {p.favorite ? " ★" : ""}
                                        </b>
                                        <small
                                            title={[p.model, p.full, p.maker]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        >
                                            #{p.id} ·{" "}
                                            {prefs.grid
                                                ? describe(p)
                                                : p.maker || p.model || describe(p)}
                                        </small>
                                    </div>
                                </div>
                                <span>{describe(p)}</span>
                                <Stock amount={p.stock} t={t} />
                                <strong>{p.location || "—"}</strong>
                            </RecordButton>
                        ))}
                    </Results>
                )}
                {!hide && item && (
                    <Inspector close={closeInspector} t={t}>
                        <Reading key={shown.id}>
                            <div className="paper">
                                <Photo p={shown} />
                                {!preview && (
                                    <div className="paw">
                                        <Tool
                                            icon={PawPrint}
                                            on={shown.favorite}
                                            label={favorite}
                                            click={toggleFavorite}
                                        />
                                    </div>
                                )}
                            </div>
                            <h2>{shown.name}</h2>
                            <div className="facts">
                                <Stage
                                    entries={entries}
                                    kind="components"
                                    value={shown.status}
                                    t={t}
                                />
                                <Stock amount={shown.stock} t={t} />
                            </div>
                            <BinLocation
                                entries={entries}
                                location={shown.location}
                                t={t}
                                connected={!!connected}
                            />
                            <dl>
                                {Object.entries({
                                    [category]: describe(shown),
                                    [t("Activity", "Активность", "Активність")]: shown.active
                                        ? t("Active", "Активен", "Активний")
                                        : t("Inactive", "Неактивен", "Неактивний"),
                                    [t("Manufacturer", "Производитель", "Виробник")]: shown.maker,
                                    [t("Power supply", "Питание", "Живлення")]: shown.power,
                                    ...specs,
                                    [t("Interface", "Интерфейс", "Інтерфейс")]:
                                        shown.interfaces.join(" · "),
                                    [location]: isBin ? "" : shown.location,
                                })
                                    .filter(([, v]) => v)
                                    .map(([k, v]) => (
                                        <div key={k}>
                                            <dt>{connected ? k : tr(k)}</dt>
                                            <dd>{v}</dd>
                                        </div>
                                    ))}
                            </dl>
                            <p>{shown.description}</p>
                        </Reading>
                        {preview ? (
                            <div className="inspectActions">
                                <small>
                                    {t(
                                        "Select this component for actions",
                                        "Выберите компонент для действий",
                                        "Виберіть компонент для дій",
                                    )}
                                </small>
                            </div>
                        ) : (
                            <div className="inspectActions">
                                <Button variant="default" leftSection={pen} onClick={editSelected}>
                                    {t("Edit component", "Изменить", "Змінити")}
                                </Button>
                                <Details
                                    edit={editSelected}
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
                                {connected && (
                                    <Tool
                                        label={t("Card CSV", "CSV карточки", "CSV картки")}
                                        icon={FileSpreadsheet}
                                        click={openCardCsv}
                                    />
                                )}
                            </div>
                        )}
                    </Inspector>
                )}
            </div>
            <footer>
                <span>
                    {t("Shown", "Показано", "Показано")} {rows.length} / {list.length} ·{" "}
                    {t("Active", "Активных", "Активних")} {list.filter((p) => p.active).length}
                </span>
                <Pager
                    count={list.length}
                    size={size}
                    page={current}
                    go={goToPage}
                    resize={setSize}
                    t={t}
                />
                <span>
                    {t("Units in selection", "Всего в выборке", "Усього у вибірці")} · {units}
                </span>
            </footer>
        </main>
    );
}
