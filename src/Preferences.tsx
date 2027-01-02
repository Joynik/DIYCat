import { ColorInput, Popover, ScrollArea, SegmentedControl, Stack, Tabs } from "@mantine/core";
import {
    Archive,
    Check,
    Database,
    FileSpreadsheet,
    Folder,
    Info,
    ListTree,
    Moon,
    Palette,
    Plug,
    Plus,
    Sun,
    Tags,
} from "lucide-react";
import * as React from "react";

import { Backup } from "./Backup";
import type { Part } from "./catalog";
import { Link } from "./Details";
import type { Entry } from "./ledger";
import { LinkedRename } from "./LinkedRename";
import { LocalOptions, type LocalProps } from "./LocalOptions";
import { Organizers } from "./Organizer";
import { References } from "./References";
import { Services } from "./Services";
import { desktop } from "./storage";
import { type Translate } from "./ui";
const tabIcons = [Palette, Database, Archive, ListTree, Tags, FileSpreadsheet, Plug, Info].map(
    (Icon) => <Icon key={Icon.displayName} size={18} />,
);
const colors = ["#ffad0a", "#77aaff", "#ff8072", "#f9d645"];
const tones = colors.map((color) => ({ color, style: { backgroundColor: color } }));
const pickerProps = { withinPortal: false };
const githubIcon = (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 0a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.24c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.49.99.11-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.8 5.62-5.48 5.92.43.38.82 1.11.82 2.24v3.29c0 .32.22.7.83.58A12 12 0 0 0 12 0Z" />
    </svg>
);
type AppearanceProps = { dark: boolean; accent: string; t: Translate; pref: LocalProps["pref"] };
function ThemeControls({ dark, accent, t, pref }: AppearanceProps) {
    const [custom, editColor] = React.useState<string | null>(null);
    const resetColor = React.useCallback(() => editColor(null), []);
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
                editColor(null);
            }
        },
        [pref],
    );
    const swatch = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => tint(e.currentTarget.value),
        [tint],
    );
    return (
        <>
            <div className="optionRow">
                <b>{t("Theme", "Тема", "Тема")}</b>
                <div className="modes">
                    {["light", "dark"].map((value, i) => (
                        <button
                            key={value}
                            className="mode"
                            value={value}
                            aria-pressed={dark === (i === 1)}
                            onClick={select}
                        >
                            {i ? <Moon size={15} /> : <Sun size={15} />}
                            {i ? t("Dark", "Тёмная", "Темна") : t("Light", "Светлая", "Світла")}
                        </button>
                    ))}
                </div>
            </div>
            <div className="optionRow">
                <b>{t("Accent color", "Цвет акцента", "Колір акценту")}</b>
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
                    <Popover position="bottom-end" width={234} shadow="sm" withinPortal={false}>
                        <Popover.Target>
                            <button
                                type="button"
                                className="customTone"
                                aria-label={t("Custom color", "Свой цвет", "Свій колір")}
                            >
                                <Plus size={16} />
                            </button>
                        </Popover.Target>
                        <Popover.Dropdown>
                            <ColorInput
                                label={t("Accent color", "Цвет акцента", "Колір акценту")}
                                format="hex"
                                value={custom ?? accent}
                                onBlur={resetColor}
                                onChange={tint}
                                popoverProps={pickerProps}
                            />
                        </Popover.Dropdown>
                    </Popover>
                </div>
            </div>
        </>
    );
}
type Options = {
    parts: Part[];
    t: Translate;
    entries: Entry[];
    save: (e: Entry) => Promise<boolean>;
    editing: (v: boolean) => void;
};
export function PreferencesPage({
    prefs,
    pref,
    title,
    libraryName,
    path,
    connected,
    actions,
    locked,
    language,
    exchange,
    tab,
    selectTab,
    block,
    switched,
    ...opts
}: Options &
    LocalProps & {
        title: string;
        libraryName: string;
        path: string;
        connected: string;
        actions: React.ReactNode;
        locked: boolean;
        language: React.ReactNode;
        exchange: React.ReactNode;
        tab: string;
        selectTab: (tab: string | null) => void;
        block: (value: boolean) => void;
        switched: (data: import("./storage").Library) => void;
    }) {
    const setDensity = React.useCallback((v: string) => pref({ dense: v === "dense" }), [pref]);
    const { t } = opts;
    const library = connected ? libraryName : t("No library", "Нет библиотеки", "Немає бібліотеки");
    const densities = React.useMemo(
        () => [
            {
                label: t("Comfortable", "Свободно", "Вільно"),
                value: "regular",
            },
            {
                label: t("Compact", "Компактно", "Компактно"),
                value: "dense",
            },
        ],
        [t],
    );
    return (
        <ScrollArea className="catalogScroll">
            <main className="preferences">
                <Tabs
                    orientation="vertical"
                    variant="pills"
                    value={tab}
                    onChange={selectTab}
                    keepMounted={false}
                    keepMountedMode="display-none"
                >
                    <Tabs.List grow={false}>
                        <h1>{title}</h1>
                        {[
                            ["interface", t("Interface", "Интерфейс", "Інтерфейс")],
                            ["library", t("Library", "Библиотека", "Бібліотека")],
                            ["backup", t("Backups", "Резервные копии", "Резервні копії")],
                            ["lists", t("Reference lists", "Справочники", "Довідники")],
                            ["status", t("Statuses", "Статусы", "Статуси")],
                            ["csv", t("CSV import", "Импорт CSV", "Імпорт CSV")],
                            ["services", t("API and services", "API и сервисы", "API та сервіси")],
                            ["about", t("About", "О программе", "Про програму")],
                        ].map(([key, label], index) => (
                            <Tabs.Tab
                                leftSection={tabIcons[index]}
                                key={key}
                                value={key}
                                disabled={locked}
                            >
                                {label}
                            </Tabs.Tab>
                        ))}
                        <small className="settingsFolder" title={library}>
                            <Folder size={18} />
                            <span>
                                {connected &&
                                    t("Working in database", "Работаем в базе", "Працюємо в базі")}
                                <strong>{library}</strong>
                            </span>
                        </small>
                    </Tabs.List>
                    <Tabs.Panel value="interface" keepMounted inert={tab !== "interface"}>
                        <h1>{t("Interface", "Интерфейс", "Інтерфейс")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Appearance, language and catalog currency",
                                "Оформление, язык и валюта каталога",
                                "Оформлення, мова й валюта каталогу",
                            )}
                        </p>
                        <section className="optionGroup">
                            <h2>{t("Appearance", "Оформление", "Оформлення")}</h2>
                            <ThemeControls
                                t={t}
                                dark={prefs.dark}
                                accent={prefs.accent}
                                pref={pref}
                            />
                            <div className="optionRow">
                                <b>{t("Density", "Плотность", "Щільність")}</b>
                                <SegmentedControl
                                    value={prefs.dense ? "dense" : "regular"}
                                    onChange={setDensity}
                                    data={densities}
                                />
                            </div>
                        </section>
                        <section className="optionGroup">
                            <h2>{t("Language and pricing", "Язык и цены", "Мова та ціни")}</h2>
                            <div className="optionRow">
                                <b>{t("App language", "Язык приложения", "Мова застосунку")}</b>
                                {language}
                            </div>
                            <LocalOptions t={t} prefs={prefs} pref={pref} />
                        </section>
                    </Tabs.Panel>
                    <Tabs.Panel value="about">
                        <h1>{t("About", "О программе", "Про програму")}</h1>
                        <div className="aboutApp">
                            <img src="/cat.png" alt="" width="96" height="96" />
                            <div className="spacer">
                                <h2>DIYCat</h2>
                                <p>
                                    {t("Version", "Версия", "Версія")}{" "}
                                    {import.meta.env.DIYCAT_VERSION}
                                </p>
                            </div>
                            <Link
                                t={t}
                                label="GitHub"
                                url="https://github.com/Joynik/DIYCat"
                                icon={githubIcon}
                            />
                        </div>
                        <p className="aboutText">
                            {t(
                                "A catalog of components, projects and purchases for your workshop.",
                                "Каталог компонентов, проектов и закупок для вашей мастерской.",
                                "Каталог компонентів, проєктів і закупівель для вашої майстерні.",
                            )}
                        </p>
                    </Tabs.Panel>
                    <Tabs.Panel value="services">
                        <h1>{t("API and services", "API и сервисы", "API та сервіси")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Rates and storage for",
                                "Курсы валют и хранение данных библиотеки",
                                "Курси валют і зберігання даних бібліотеки",
                            )}{" "}
                            «{library}»
                        </p>
                        <Services block={block} path={path} uuid={connected} t={t} />
                    </Tabs.Panel>
                    <Tabs.Panel value="library" keepMounted inert={tab !== "library"}>
                        <h1>{t("Library", "Библиотека", "Бібліотека")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Choose a database for the application and terminal commands.",
                                "Выберите базу для приложения и команд в терминале.",
                                "Виберіть базу для застосунку й команд у терміналі.",
                            )}
                        </p>
                        <Stack>
                            {desktop ? (
                                actions
                            ) : (
                                <p>
                                    {t(
                                        "Demo · changes are temporary",
                                        "Демо без сохранения",
                                        "Демо без збереження",
                                    )}
                                </p>
                            )}
                        </Stack>
                    </Tabs.Panel>
                    <Tabs.Panel value="backup">
                        <h1>{t("Backups", "Резервные копии", "Резервні копії")}</h1>
                        <p className="settingsHint">
                            {t("Library", "Библиотека", "Бібліотека")} «{library}»
                        </p>
                        {desktop ? (
                            <Backup
                                uuid={connected}
                                path={path}
                                key={path}
                                block={block}
                                switched={switched}
                                t={t}
                                disabled={locked}
                                connected={!!connected}
                            />
                        ) : (
                            <p>
                                {t(
                                    "Available in the desktop app.",
                                    "Доступно в приложении для macOS.",
                                    "Доступно в застосунку для macOS.",
                                )}
                            </p>
                        )}
                    </Tabs.Panel>
                    <Tabs.Panel value="status">
                        <h1>{t("Statuses", "Статусы", "Статуси")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Order, labels and impact on inventory",
                                "Порядок, подписи и влияние на остатки",
                                "Порядок, підписи та вплив на залишки",
                            )}
                        </p>
                        <Stack>
                            <References {...opts} statuses />
                            {connected && <LinkedRename {...opts} statuses disabled={locked} />}
                        </Stack>
                    </Tabs.Panel>
                    <Tabs.Panel value="lists">
                        <h1>{t("Reference lists", "Справочники", "Довідники")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Shared values for cards and orders",
                                "Общие значения для карточек и заказов",
                                "Спільні значення для карток і замовлень",
                            )}
                        </p>
                        <Stack>
                            <References {...opts} />
                            <Organizers {...opts} disabled={locked} />
                            {connected && (
                                <LinkedRename {...opts} statuses={false} disabled={locked} />
                            )}
                        </Stack>
                    </Tabs.Panel>
                    <Tabs.Panel value="csv">
                        <h1>{t("CSV import", "Импорт CSV", "Імпорт CSV")}</h1>
                        <p className="settingsHint">
                            {t(
                                "Review changes before saving to the library",
                                "Проверка изменений перед записью в библиотеку",
                                "Перевірка змін перед записом у бібліотеку",
                            )}
                        </p>
                        {exchange}
                    </Tabs.Panel>
                </Tabs>
            </main>
        </ScrollArea>
    );
}
