import { Button, Group, Modal, Select, Stack } from "@mantine/core";
import * as React from "react";

import { Backup } from "../Backup";
import { Exchange } from "../Exchange";
import { Libraries } from "../Libraries";
import { PreferencesPage } from "../Preferences";
import type { LibrarySession } from "./useLibrarySession";
import type { CatalogState } from "./useWindowCatalog";
import type { WindowNavigation } from "./useWindowNavigation";
const StablePreferences = React.memo(PreferencesPage);

const languages = [
    { label: "English", value: "en" },
    { label: "Русский", value: "ru" },
    { label: "Українська", value: "uk" },
];

const languagePopover = { withinPortal: false };

type Props = Pick<
    React.ComponentProps<typeof PreferencesPage>,
    "t" | "prefs" | "pref" | "libraryName" | "title" | "save"
> & {
    session: LibrarySession;
    nav: WindowNavigation;
    catalog: CatalogState;
    existingLibrary: () => Promise<void>;
};
export function WindowSettings({
    session,
    nav,
    catalog,
    existingLibrary,
    prefs,
    pref,
    t,
    libraryName,
    title,
    save,
}: Props) {
    const {
        welcome,
        enterDemo,
        path,
        connected,
        scheduledBackup,
        setBusy,
        parts,
        entries,
        busy,
        csvBusy,
        busyCsv,
        refreshCatalog,
    } = session;
    const {
        page,
        editing,
        draft,
        switchLibrary,
        settings,
        markEditing,
        selectTab,
        generation,
        csvScope,
    } = nav;
    const {
        paths,
        browse: { item },
    } = catalog;
    const { lang } = prefs;
    const setLanguage = React.useCallback(
        (value: string | null) => value && pref({ lang: value }),
        [pref],
    );
    const readingFolders = welcome || settings === "library";
    const actions = React.useMemo(
        () => (
            <Libraries
                visible={readingFolders}
                scheduledBackup={scheduledBackup}
                key={path}
                t={t}
                uuid={connected}
                path={path}
                open={existingLibrary}
                disabled={busy || !!draft || editing || csvBusy}
                block={setBusy}
                switched={switchLibrary}
            />
        ),
        [
            setBusy,
            path,
            t,
            connected,
            existingLibrary,
            readingFolders,
            scheduledBackup,
            busy,
            draft,
            editing,
            csvBusy,
            switchLibrary,
        ],
    );
    const language = React.useMemo(
        () => (
            <Select
                aria-label={t("Language", "Язык", "Мова")}
                allowDeselect={false}
                data={languages}
                comboboxProps={languagePopover}
                value={lang}
                onChange={setLanguage}
            />
        ),
        [lang, setLanguage, t],
    );
    const exchange = React.useMemo(
        () => (
            <Exchange
                paths={paths}
                key={path}
                path={path}
                uuid={connected}
                parts={parts}
                t={t}
                initialMode={csvScope ?? "products"}
                selected={item?.id}
                editing={busyCsv}
                refresh={refreshCatalog}
            />
        ),
        [busyCsv, paths, path, connected, parts, t, csvScope, item?.id, refreshCatalog],
    );

    if (welcome) {
        return (
            <Modal
                centered
                opened
                onClose={enterDemo}
                size="lg"
                withCloseButton={false}
                closeOnEscape={false}
                closeOnClickOutside={false}
                title="DIYCat"
            >
                <Stack>
                    {language}
                    <b>{t("Local library", "Локальная библиотека", "Локальна бібліотека")}</b>
                    {actions}
                    <Group gap="xs">
                        <Backup
                            block={setBusy}
                            switched={switchLibrary}
                            t={t}
                            disabled={busy || !!draft || editing}
                            connected={!!connected}
                        />
                        <Button disabled={busy} variant="default" onClick={enterDemo}>
                            {t(
                                "Explore demo · changes are temporary",
                                "Демо без сохранения",
                                "Демо без збереження",
                            )}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        );
    }
    return settings !== null ? (
        <div className="pageSlot" inert={page !== 9}>
            <StablePreferences
                libraryName={libraryName}
                prefs={prefs}
                pref={pref}
                parts={parts}
                key={generation}
                block={setBusy}
                switched={switchLibrary}
                title={title}
                t={t}
                path={path}
                connected={connected}
                actions={actions}
                entries={entries}
                save={save}
                editing={markEditing}
                language={language}
                locked={editing || csvBusy}
                tab={settings}
                selectTab={selectTab}
                exchange={exchange}
            />
        </div>
    ) : null;
}
