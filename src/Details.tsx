import { Button, Group, Modal, Stack } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { Check, Clipboard, ExternalLink, Eye } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { categoryLabel, categoryPaths, type Entry, type Line, preferred } from "./ledger";
import { inheritedRules, previewFields } from "./specs";
import { desktop } from "./storage";
import { Picture, Tool, type Translate } from "./ui";

const empty: string[] = [];
function Link({ url, label, t }: { url: string; label: string; t: Translate }) {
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
            <Button variant="default" type="button" onClick={open}>
                {label} <ExternalLink size={14} />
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
    const copy = React.useCallback(async () => {
        try {
            await navigator.clipboard.writeText(line.tracking);
            set(line.tracking);
            fail(false);
        } catch {
            fail(true);
        }
    }, [line.tracking]);
    if (!line.url && !line.sellerUrl && !line.tracking) {
        return null;
    }
    return (
        <Group>
            <Link url={line.sellerUrl} t={t} label={t("Seller", "Продавец", "Продавець")} />
            <Link url={line.url} t={t} label={t("Product", "Товар", "Товар")} />
            {line.tracking && (
                <>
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
                </>
            )}
            {failed && (
                <small>{t("Copy manually", "Скопируйте вручную", "Скопіюйте вручну")}</small>
            )}
        </Group>
    );
}
function Photos({ photos, name }: { photos: string[]; name: string }) {
    const [index, select] = React.useState(0);
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => select(Number(e.currentTarget.value)),
        [],
    );
    if (!photos.length) {
        return null;
    }
    return (
        <Stack>
            <Picture
                className="detailPhoto"
                src={photos[index] ?? photos[0]}
                thumbnail={false}
                alt={name}
            />
            {photos.length > 1 && (
                <Group>
                    {photos.map((src, i) => (
                        <button
                            className="detailThumb"
                            type="button"
                            key={src}
                            value={i}
                            aria-pressed={i === index}
                            onClick={choose}
                        >
                            <Picture src={src} width={58} height={58} alt={name + " " + (i + 1)} />
                        </button>
                    ))}
                </Group>
            )}
        </Stack>
    );
}
export function Details({
    part,
    project,
    projectEditor,
    parts,
    entries,
    t,
}: {
    part?: Part;
    project?: Entry;
    projectEditor?: (project: Entry, done: () => void) => React.ReactNode;
    parts?: Part[];
    entries: Entry[];
    t: Translate;
}) {
    const [opened, show] = React.useState(false);
    const open = React.useCallback(() => show(true), []);
    const close = React.useCallback(() => show(false), []);
    const [editing, setEditing] = React.useState(false);
    const startEditing = React.useCallback(() => setEditing(true), []);
    const finishEditing = React.useCallback(() => setEditing(false), []);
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
    const label = t("View details", "Подробнее", "Докладніше") + " · " + name;
    return (
        <>
            <Tool label={label} icon={Eye} click={open} />
            {opened && (
                <Modal
                    opened
                    centered
                    size="lg"
                    title={name}
                    onClose={editing ? finishEditing : close}
                    closeOnClickOutside={!editing}
                    closeOnEscape={!editing}
                    withCloseButton={!editing}
                >
                    {editing && projectEditor && project ? (
                        projectEditor(project, finishEditing)
                    ) : (
                        <Stack className="detailContent">
                            {project && (
                                <>
                                    <b>
                                        {[project.group, project.name, project.status]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </b>
                                    {project.updatedAt && (
                                        <small>
                                            {t("Updated", "Обновлено", "Оновлено")} ·{" "}
                                            {new Date(project.updatedAt * 1000).toLocaleDateString(
                                                t("en-US", "ru-RU", "uk-UA"),
                                            )}
                                        </small>
                                    )}
                                    {projectEditor && (
                                        <Button onClick={startEditing}>
                                            {t(
                                                "Edit components and photos",
                                                "Изменить компоненты и фото",
                                                "Змінити компоненти й фото",
                                            )}
                                        </Button>
                                    )}
                                    {project.lines.map((line) => {
                                        const component = parts?.find(
                                            (row) => row.id === line.component,
                                        );
                                        return component ? (
                                            <Group key={line.component}>
                                                <Details part={component} entries={entries} t={t} />
                                                <b>
                                                    {component.name} × {line.quantity}
                                                </b>
                                                <small>
                                                    {t("Stock", "Остаток", "Залишок")} ·{" "}
                                                    {component.stock}
                                                </small>
                                            </Group>
                                        ) : null;
                                    })}
                                </>
                            )}
                            <Photos photos={part?.photos ?? project?.photos ?? empty} name={name} />
                            {part && (
                                <>
                                    <b>
                                        {[part.full, part.model, part.article, part.maker]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </b>
                                    <small>
                                        {[
                                            categoryLabel(path) ?? part.category,
                                            part.location,
                                            part.status,
                                            part.slug,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </small>
                                    <p>
                                        {t("Stock", "Остаток", "Залишок")} · {part.stock}
                                    </p>
                                    <div>
                                        {[part.width, part.length, part.height].map(
                                            (value, i) =>
                                                value && (
                                                    <span key={["W", "L", "H"][i]}>
                                                        {
                                                            [
                                                                t("Width", "Ширина", "Ширина"),
                                                                t("Length", "Длина", "Довжина"),
                                                                t("Height", "Высота", "Висота"),
                                                            ][i]
                                                        }{" "}
                                                        · {value} mm{" "}
                                                    </span>
                                                ),
                                        )}
                                    </div>
                                    <p>{part.description}</p>
                                    <p>
                                        {[part.power, ...part.interfaces]
                                            .filter(Boolean)
                                            .join(" · ")}
                                    </p>
                                    {values.map(([key, value]) => (
                                        <Group justify="space-between" key={key}>
                                            <b>{key}</b>
                                            <span>{value}</span>
                                        </Group>
                                    ))}
                                    {part.specs && <p>{part.specs}</p>}
                                    {part.compatibilityNotes && <p>{part.compatibilityNotes}</p>}
                                    <Link
                                        url={part.storeUrl}
                                        label={t("Store", "Магазин", "Магазин")}
                                        t={t}
                                    />
                                    {entries
                                        .filter((e) => e.lines.some((l) => l.component === part.id))
                                        .map((e) => (
                                            <div key={e.id}>
                                                <b>
                                                    {e.kind === "purchase"
                                                        ? t("Purchase", "Закупка", "Закупівля")
                                                        : e.kind === "project"
                                                          ? t("Project", "Проект", "Проєкт")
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
                                </>
                            )}
                            <p>{part?.notes ?? project?.notes}</p>
                        </Stack>
                    )}
                </Modal>
            )}
        </>
    );
}
