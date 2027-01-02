import { Button, Modal, ScrollArea, SegmentedControl, TextInput } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import {
    LayoutGrid,
    PanelRight,
    Plus,
    Search,
    SlidersHorizontal,
    Star,
    Table2,
    X,
} from "lucide-react";
import * as React from "react";

import type { Preferences } from "./storage";
import { toneStyle, Tool, type Translate } from "./ui";
const plus = <Plus size={16} />;
const searchIcon = <Search size={17} />;
type Children = { children?: React.ReactNode };
export type ViewProps = {
    prefs: Preferences;
    pref: (patch: Partial<Preferences>) => void;
    t: Translate;
};

export function BrowseHeader({ children }: Children) {
    return (
        <ScrollArea.Autosize className="browseHeader" mah="50dvh" type="auto">
            <header>{children}</header>
        </ScrollArea.Autosize>
    );
}
export function Reading({ children }: Children) {
    return (
        <ScrollArea className="readingArea" type="auto">
            <div className="reading">{children}</div>
        </ScrollArea>
    );
}
export function PageTitle({
    title,
    count,
    create,
    label,
    children,
}: Children & { title: string; count?: number; create?: () => void; label?: string }) {
    return (
        <div className="pageTitle">
            <h1>
                {title}
                {count !== undefined && <small>{count}</small>}
            </h1>
            {children}
            {create && (
                <Button leftSection={plus} onClick={create}>
                    {label}
                </Button>
            )}
        </div>
    );
}
export function BrowseTools({
    prefs,
    pref,
    t,
    query,
    change,
    hint,
    active,
    starred,
    toggleStar,
    journal,
    quickFilters,
    children,
}: ViewProps &
    Children & {
        query: string;
        change: React.ChangeEventHandler<HTMLInputElement>;
        hint: string;
        active: boolean;
        starred?: boolean;
        journal?: boolean;
        quickFilters?: React.ReactNode;
        toggleStar?: () => void;
    }) {
    const [expanded, setExpanded] = React.useState(false);
    const input = React.useRef<HTMLInputElement>(null);
    const focusSearch = React.useCallback(() => {
        const field = input.current;
        if (field && !field.closest("[inert]")) {
            field.focus();
        }
    }, []);
    useHotkeys([["mod+k", focusSearch]], []);
    const toggle = React.useCallback(() => setExpanded((old) => !old), []);
    const formats = React.useMemo(
        () => [
            {
                value: "table",
                label: (
                    <span className="viewLabel">
                        <Table2 size={16} />
                        {t("Table", "Таблица", "Таблиця")}
                    </span>
                ),
            },
            {
                value: "grid",
                label: (
                    <span className="viewLabel">
                        <LayoutGrid size={16} />
                        {t("Grid", "Плитка", "Плитка")}
                    </span>
                ),
            },
        ],
        [t],
    );
    const changeView = React.useCallback(
        (value: string) => pref({ grid: value === "grid" }),
        [pref],
    );
    const preview = React.useCallback(() => pref({ hide: !prefs.hide }), [pref, prefs.hide]);
    return (
        <>
            <div className="browseTools">
                <TextInput
                    ref={input}
                    aria-label={hint}
                    placeholder={hint}
                    value={query}
                    onChange={change}
                    leftSection={searchIcon}
                    rightSection="⌘K"
                />
                {quickFilters}
                <Button
                    className="filterButton"
                    variant="default"
                    aria-expanded={expanded}
                    data-on={expanded || active}
                    aria-label={t(
                        "Filters and sorting",
                        "Фильтры и сортировка",
                        "Фільтри й сортування",
                    )}
                    onClick={toggle}
                >
                    <SlidersHorizontal size={16} />
                    <span>{t("Filters", "Фильтры", "Фільтри")}</span>
                </Button>
                {toggleStar && (
                    <Tool
                        icon={Star}
                        label={t("Favorites", "Избранное", "Обране")}
                        click={toggleStar}
                        on={starred}
                    />
                )}
                {!journal && (
                    <>
                        <SegmentedControl
                            value={prefs.grid ? "grid" : "table"}
                            onChange={changeView}
                            data={formats}
                        />
                        <Tool
                            icon={PanelRight}
                            label={t("Quick view", "Просмотр", "Перегляд")}
                            on={!prefs.hide}
                            click={preview}
                        />
                    </>
                )}
            </div>
            {expanded && (
                <Modal
                    centered
                    opened
                    onClose={toggle}
                    size={490}
                    title={t("Filters and sorting", "Фильтры и сортировка", "Фільтри й сортування")}
                >
                    <div className="filterPanel">
                        {children}
                        <Button fullWidth onClick={toggle}>
                            {t("Show", "Показать", "Показати")}
                        </Button>
                    </div>
                </Modal>
            )}
        </>
    );
}
export function ScopeBar({
    options,
    value,
    change,
}: {
    options: { key: string; label: string; count: number; tone?: string; color?: string }[];
    value: string;
    change: (value: string) => void;
}) {
    const choose = React.useCallback(
        (event: React.MouseEvent<HTMLButtonElement>) => change(event.currentTarget.value),
        [change],
    );
    return (
        <ScrollArea type="auto" scrollbars="x">
            <div className="scopeBar">
                {options.map((option) => (
                    <button
                        type="button"
                        key={option.key}
                        value={option.key}
                        onClick={choose}
                        aria-pressed={value === option.key}
                        data-tone={option.tone}
                        style={toneStyle(option.color)}
                    >
                        {option.label}
                        <span>{option.count}</span>
                    </button>
                ))}
            </div>
        </ScrollArea>
    );
}
export function Results({
    grid,
    headers,
    children,
}: { grid: boolean; headers: string[] } & Children) {
    const area = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        const node = area.current;
        const selected = node?.querySelector<HTMLElement>('button[aria-pressed="true"]');
        if (!node || !selected) {
            return;
        }
        const outer = node.getBoundingClientRect(),
            inner = selected.getBoundingClientRect();
        const top = outer.top + (grid ? 0 : 44);
        if (inner.bottom > outer.bottom) {
            node.scrollTop += inner.bottom - outer.bottom;
        } else if (inner.top < top) {
            node.scrollTop -= top - inner.top;
        }
    }, [grid]);
    return (
        <ScrollArea className="resultArea" viewportRef={area} type="auto">
            <section className={grid ? "grid" : "rows"}>
                {!grid && (
                    <div className="columns">
                        {headers.map((label) => (
                            <span key={label}>{label}</span>
                        ))}
                    </div>
                )}
                {children}
            </section>
        </ScrollArea>
    );
}
export function Inspector({ close, t, children }: { close: () => void; t: Translate } & Children) {
    return (
        <aside className="inspector">
            <div className="inspectTitle">
                <b>{t("Quick view", "Быстрый просмотр", "Швидкий перегляд")}</b>
                <Tool icon={X} label={t("Close", "Закрыть", "Закрити")} click={close} />
            </div>
            {children}
        </aside>
    );
}
export function RecordButton({
    id,
    selected,
    choose,
    open,
    children,
    peek,
}: Children & {
    id: number;
    selected: boolean;
    choose: React.MouseEventHandler<HTMLButtonElement>;
    open: React.ReactEventHandler<HTMLButtonElement>;
    peek?: (id: number | null) => void;
}) {
    const enter = React.useCallback(() => peek?.(id), [peek, id]);
    const leave = React.useCallback(() => peek?.(null), [peek]);
    const activate = React.useCallback(
        (event: React.KeyboardEvent<HTMLButtonElement>) => {
            if (event.key === "Enter") {
                event.preventDefault();
                if (!event.repeat) {
                    open(event);
                }
            }
        },
        [open],
    );
    return (
        <button
            type="button"
            aria-pressed={selected}
            data-on={selected}
            value={id}
            onClick={choose}
            onDoubleClick={open}
            onMouseEnter={peek ? enter : undefined}
            onMouseLeave={peek ? leave : undefined}
            onFocus={peek ? enter : undefined}
            onBlur={peek ? leave : undefined}
            onKeyDown={activate}
        >
            {children}
        </button>
    );
}
export function NoMatches({ reset, t }: { reset: () => void; t: Translate }) {
    return (
        <div className="noMatches">
            <b>{t("No matches", "Ничего не найдено", "Нічого не знайдено")}</b>
            <Button variant="default" onClick={reset}>
                {t("Clear filters", "Сбросить фильтры", "Скинути фільтри")}
            </Button>
        </div>
    );
}
