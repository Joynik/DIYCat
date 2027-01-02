import { Button, Group, Stack, Tabs } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { Check, Clipboard, ExternalLink, Eye } from "lucide-react";
import * as React from "react";

import { CardDialog } from "./CardDialog";
import { CardHistory } from "./CardHistory";
import type { Part } from "./catalog";
import { Documents } from "./Documents";
import { categoryLabel, categoryPaths, type Entry, type Line, preferred } from "./ledger";
import { LibraryIdentity } from "./libraryIdentity";
import { Photos } from "./Photos";
import { formatDimension } from "./positions";
import { inheritedRules, previewFields } from "./specs";
import { Stage } from "./Stage";
import { desktop } from "./storage";
import { Photo, Tool, type Translate } from "./ui";

const externalIcon = <ExternalLink size={14} />;
const empty: string[] = [];
export function Link({
    url,
    label,
    t,
    icon,
}: {
    url: string;
    label: string;
    t: Translate;
    icon?: React.ReactNode;
}) {
    const [error, fail] = React.useState(false);
    const open = React.useCallback(async () => {
        try {
            const target = new URL(url);
            if (!["https:", "http:"].includes(target.protocol)) {
                throw Error();
            }
            if (desktop) {
                await invoke("open_link", { url: target.href });
            } else {
                window.open(target.href, "_blank", "noopener,noreferrer");
            }
        } catch {
            fail(true);
        }
    }, [url]);
    return url ? (
        <>
            <Button
                variant="default"
                type="button"
                onClick={open}
                aria-label={label}
                title={label}
                rightSection={icon ? undefined : externalIcon}
            >
                {icon ?? label}
            </Button>
            {error && (
                <small>
                    {t(
                        "Cannot open URL",
                        "Не удалось открыть ссылку",
                        "Не вдалося відкрити посилання",
                    )}
                </small>
            )}
        </>
    ) : null;
}
export function OrderLinks({ line, t }: { line: Line; t: Translate }) {
    const [copied, set] = React.useState("");
    const [failed, fail] = React.useState(false);
    const write = React.useCallback(async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            set(text);
            fail(false);
        } catch {
            fail(true);
        }
    }, []);
    const copy = React.useCallback(() => void write(line.tracking), [write, line.tracking]);
    const copyUrl = React.useCallback(() => void write(line.url), [write, line.url]);
    if (!line.url && !line.sellerUrl && !line.tracking) {
        return null;
    }
    return (
        <Group gap="xs" className="orderLinks">
            <Link url={line.sellerUrl} t={t} label={t("Seller", "Продавец", "Продавець")} />
            <Link url={line.url} t={t} label={t("Product", "Товар", "Товар")} />
            {line.url && (
                <Tool
                    label={t(
                        "Copy product link",
                        "Скопировать ссылку на товар",
                        "Скопіювати посилання на товар",
                    )}
                    click={copyUrl}
                    icon={copied === line.url ? Check : Clipboard}
                />
            )}
            {line.tracking && (
                <Group wrap="nowrap" gap="xs" className="trackingNumber">
                    <span>{line.tracking}</span>
                    <Tool
                        icon={copied === line.tracking ? Check : Clipboard}
                        label={t(
                            "Copy tracking number",
                            "Скопировать трек-номер",
                            "Скопіювати трек-номер",
                        )}
                        click={copy}
                    />
                </Group>
            )}
            {failed && (
                <small>{t("Copy manually", "Скопируйте вручную", "Скопіюйте вручну")}</small>
            )}
        </Group>
    );
}
export const LinkedPartEditor = React.createContext<((part: Part) => void) | null>(null);

export function Details({
    button = false,
    edit,
    openProject,
    part,
    project,
    projectEditor,
    onEditing,
    parts,
    entries,
    t,
}: {
    button?: boolean;
    edit?: () => void;
    openProject?: React.ReactEventHandler<HTMLButtonElement>;
    part?: Part;
    project?: Entry;
    onEditing?: (value: boolean) => void;
    projectEditor?: (project: Entry, done: () => void) => React.ReactNode;
    parts?: Part[];
    entries: Entry[];
    t: Translate;
}) {
    const [opened, show] = React.useState(false);
    const open = React.useCallback(() => show(true), []);
    const close = React.useCallback(() => show(false), []);
    const [editing, setEditing] = React.useState(false);
    const startEditing = React.useCallback(() => {
        setEditing(true);
        onEditing?.(true);
    }, [onEditing]);
    const finishEditing = React.useCallback(() => {
        setEditing(false);
        onEditing?.(false);
    }, [onEditing]);
    const editLinked = React.useContext(LinkedPartEditor);
    const editNow = React.useCallback(() => {
        close();
        if (edit) {
            edit();
        } else if (part) {
            editLinked?.(part);
        }
    }, [close, edit, editLinked, part]);
    const name = part?.name ?? project?.name ?? "";
    const path = React.useMemo(
        () => (opened && part ? categoryPaths(entries).get(part.category) : undefined),
        [entries, opened, part],
    );
    const values = React.useMemo(() => {
        if (!part || !opened) {
            return [];
        }
        const rules = inheritedRules(path);
        return Object.entries(
            previewFields(rules, part, t, preferred(entries, "separators")),
        ).filter(([, v]) => v);
    }, [entries, opened, part, t, path]);
    const identity = React.useContext(LibraryIdentity);
    const label = t("View details", "Подробнее", "Докладніше") + " · " + name;
    return (
        <>
            {button ? (
                <Button variant="default" onClick={open}>
                    {t("Details", "Подробнее", "Докладніше")}
                </Button>
            ) : (
                <Tool label={label} icon={Eye} click={open} />
            )}
            {opened && (
                <CardDialog
                    opened
                    centered
                    size={editing ? "90vw" : part ? 880 : 740}
                    title={name}
                    onClose={editing ? finishEditing : close}
                    closeOnClickOutside={!editing}
                    closeOnEscape={!editing}
                    withCloseButton={!editing}
                >
                    {editing && projectEditor && project ? (
                        projectEditor(project, finishEditing)
                    ) : (
                        <Stack className="cardBody">
                            {part && (
                                <Tabs defaultValue="card" keepMounted={false} variant="pills">
                                    <Tabs.List>
                                        <Tabs.Tab value="card">
                                            {t("Card", "Карточка", "Картка")}
                                        </Tabs.Tab>
                                        {identity && !!part.revision && (
                                            <Tabs.Tab value="history">
                                                {t(
                                                    "Change history",
                                                    "История изменений",
                                                    "Історія змін",
                                                )}
                                            </Tabs.Tab>
                                        )}
                                    </Tabs.List>
                                    <Tabs.Panel value="card">
                                        <div className="cardFacts">
                                            <Stack align="center">
                                                <Photos
                                                    crops={part.crops}
                                                    t={t}
                                                    photos={part.photos}
                                                    name={name}
                                                />
                                                {!part.photos.length && <Photo p={part} />}
                                                <Group>
                                                    <Stage
                                                        entries={entries}
                                                        kind="components"
                                                        value={part.status}
                                                        t={t}
                                                    />
                                                    <b>
                                                        {part.stock} {t("pcs", "шт.", "шт.")}
                                                    </b>
                                                    {part.location}
                                                </Group>
                                                <small>
                                                    {part.active
                                                        ? t("Active", "Активен", "Активний")
                                                        : t("Inactive", "Неактивен", "Неактивний")}
                                                </small>
                                            </Stack>
                                            <dl>
                                                {[
                                                    [
                                                        t("Category", "Категория", "Категорія"),
                                                        categoryLabel(path) ?? part.category,
                                                    ],
                                                    [
                                                        t(
                                                            "Full name",
                                                            "Полное название",
                                                            "Повна назва",
                                                        ),
                                                        part.full,
                                                    ],
                                                    [t("Model", "Модель", "Модель"), part.model],
                                                    [
                                                        t("Article", "Артикул", "Артикул"),
                                                        part.article,
                                                    ],
                                                    [
                                                        t(
                                                            "Manufacturer",
                                                            "Производитель",
                                                            "Виробник",
                                                        ),
                                                        part.maker,
                                                    ],
                                                    ...values,
                                                    [t("Power", "Питание", "Живлення"), part.power],
                                                    [
                                                        t("Interfaces", "Интерфейсы", "Інтерфейси"),
                                                        part.interfaces.join(", "),
                                                    ],
                                                    [
                                                        t("Width, mm", "Ширина, мм", "Ширина, мм"),
                                                        part.width
                                                            ? formatDimension(part.width)
                                                            : "",
                                                    ],
                                                    [
                                                        t("Length, mm", "Длина, мм", "Довжина, мм"),
                                                        part.length
                                                            ? formatDimension(part.length)
                                                            : "",
                                                    ],
                                                    [
                                                        t("Height, mm", "Высота, мм", "Висота, мм"),
                                                        part.height
                                                            ? formatDimension(part.height)
                                                            : "",
                                                    ],
                                                    ["Slug", part.slug],
                                                ].map(([key, value]) =>
                                                    value ? (
                                                        <div key={key + "-" + value}>
                                                            <dt>{key}</dt>
                                                            <dd>{value}</dd>
                                                        </div>
                                                    ) : null,
                                                )}
                                            </dl>
                                        </div>
                                        <Stack gap="xs">
                                            {part.description && <p>{part.description}</p>}
                                            {part.specs && <p>{part.specs}</p>}
                                            {part.compatibilityNotes && (
                                                <p>{part.compatibilityNotes}</p>
                                            )}
                                            {part.notes && <p>{part.notes}</p>}
                                            <Link
                                                url={part.storeUrl}
                                                label={t("Store", "Магазин", "Магазин")}
                                                t={t}
                                            />
                                            <Documents files={part.documents} t={t} />
                                            {entries.some((e) =>
                                                e.lines.some((l) => l.component === part.id),
                                            ) && (
                                                <details>
                                                    <summary>
                                                        {t(
                                                            "Linked records",
                                                            "Связанные записи",
                                                            "Пов’язані записи",
                                                        )}
                                                    </summary>
                                                    {entries
                                                        .filter((e) =>
                                                            e.lines.some(
                                                                (l) => l.component === part.id,
                                                            ),
                                                        )
                                                        .map((e) => (
                                                            <div key={e.id}>
                                                                <b>
                                                                    {e.kind === "purchase"
                                                                        ? t(
                                                                              "Purchase",
                                                                              "Закупка",
                                                                              "Закупівля",
                                                                          )
                                                                        : e.kind === "project"
                                                                          ? t(
                                                                                "Project",
                                                                                "Проект",
                                                                                "Проєкт",
                                                                            )
                                                                          : t(
                                                                                "Expense",
                                                                                "Списание",
                                                                                "Списання",
                                                                            )}{" "}
                                                                    · {e.name}
                                                                </b>{" "}
                                                                · {e.date} ×{" "}
                                                                {e.lines.reduce(
                                                                    (n, l) =>
                                                                        l.component === part.id
                                                                            ? n + l.quantity
                                                                            : n,
                                                                    0,
                                                                )}
                                                            </div>
                                                        ))}
                                                </details>
                                            )}
                                        </Stack>
                                    </Tabs.Panel>
                                    <Tabs.Panel value="history">
                                        <CardHistory
                                            key={part.id + "-" + part.revision}
                                            part={part}
                                            t={t}
                                        />
                                    </Tabs.Panel>
                                </Tabs>
                            )}
                            {project && (
                                <>
                                    <Group>
                                        <Stage
                                            entries={entries}
                                            kind="projects"
                                            value={project.status}
                                            t={t}
                                        />
                                        <small>
                                            {[
                                                project.group,
                                                project.updatedAt
                                                    ? new Date(
                                                          project.updatedAt * 1000,
                                                      ).toLocaleDateString()
                                                    : project.date,
                                                project.inactive &&
                                                    t("Inactive", "Неактивен", "Неактивний"),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </small>
                                    </Group>
                                    <h3>{t("Project parts", "Состав проекта", "Склад проєкту")}</h3>
                                    <div className="previewLines">
                                        {project.lines.map((line) => {
                                            const component = parts?.find(
                                                (row) => row.id === line.component,
                                            );
                                            return component ? (
                                                <div key={line.component}>
                                                    <Photo p={component} thumbnail />
                                                    <b className="spacer">{component.name}</b>
                                                    <small>{component.location}</small>
                                                    <strong
                                                        data-short={component.stock < line.quantity}
                                                    >
                                                        {component.stock} / {line.quantity}
                                                    </strong>
                                                    <Details
                                                        part={component}
                                                        entries={entries}
                                                        t={t}
                                                    />
                                                </div>
                                            ) : null;
                                        })}
                                    </div>
                                    {project.notes && <p>{project.notes}</p>}
                                    <Photos
                                        compact
                                        crops={project.crops}
                                        t={t}
                                        photos={project.photos ?? empty}
                                        name={name}
                                    />
                                    <Documents files={project.documents} t={t} />
                                </>
                            )}
                            <Group justify="end">
                                {project && projectEditor && (
                                    <Button variant="default" onClick={startEditing}>
                                        {t(
                                            "Edit components and photos",
                                            "Изменить компоненты и фото",
                                            "Змінити компоненти й фото",
                                        )}
                                    </Button>
                                )}
                                <Button variant="default" onClick={close}>
                                    {t("Close", "Закрыть", "Закрити")}
                                </Button>
                                {project && openProject && (
                                    <Button value={project.id} onClick={openProject}>
                                        {t("Edit", "Изменить", "Змінити")}
                                    </Button>
                                )}
                                {(edit || (part && editLinked)) && (
                                    <Button onClick={editNow}>
                                        {t("Edit", "Изменить", "Змінити")}
                                    </Button>
                                )}
                            </Group>
                        </Stack>
                    )}
                </CardDialog>
            )}
        </>
    );
}
