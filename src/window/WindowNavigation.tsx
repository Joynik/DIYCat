import { Button, Group, Modal, Stack } from "@mantine/core";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import * as React from "react";

import { pageIcons } from "../navigation";
import { Tool, type Translate } from "../ui";
import type { WindowNavigation } from "./useWindowNavigation";

export function Sidebar({
    compact,
    t,
    toggleNav,
    nav,
    libraryName,
    labels,
    settingsTitle,
    csvBusy,
}: {
    compact: boolean;
    t: Translate;
    toggleNav: () => void;
    nav: WindowNavigation;
    libraryName: string;
    labels: string[];
    settingsTitle: string;
    csvBusy: boolean;
}) {
    const { page, go, pendingPage, keepEditing, leave } = nav;
    return (
        <>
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
                {pageIcons.map((Icon, i) => (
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
                <dl className="sidebarInfo">
                    <dt>{t("Database", "База", "База")}</dt>
                    <dd title={libraryName}>{libraryName}</dd>
                    <dt>DIYCat</dt>
                    <dd>{import.meta.env.DIYCAT_VERSION}</dd>
                </dl>
            </nav>
            {pendingPage !== null && (
                <Modal
                    opened
                    onClose={keepEditing}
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
                            <Button data-autofocus onClick={keepEditing}>
                                {t(
                                    "Keep editing",
                                    "Продолжить редактирование",
                                    "Продовжити редагування",
                                )}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
        </>
    );
}
