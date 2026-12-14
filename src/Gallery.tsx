import { Button, FileButton, Group, Stack } from "@mantine/core";
import { ArrowDown, ArrowUp, Upload, X } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { Photo, Picture, Tool, type Translate } from "./ui";
function allowDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
}

export function Gallery({
    photos,
    part,
    t,
    onChange,
    busy,
    setBusy,
}: {
    photos: string[];
    part?: Part;
    t: Translate;
    onChange: (photos: string[]) => void;
    busy: boolean;
    setBusy: (busy: boolean) => void;
}) {
    const reorderListItem = React.useCallback(
        ({ from, to }: { from: number; to: number }) => {
            const next = [...photos];
            next.splice(to, 0, ...next.splice(from, 1));
            onChange(next);
        },
        [photos, onChange],
    );
    const removeListItem = React.useCallback(
        (index: number) => onChange(photos.filter((_, i) => i !== index)),
        [photos, onChange],
    );
    const [error, setError] = React.useState(false);
    const upload = React.useCallback(
        async (files: File[]) => {
            setBusy(true);
            setError(false);
            try {
                const added = await Promise.all(
                    files
                        .filter((f) => ["image/jpeg", "image/png", "image/webp"].includes(f.type))
                        .map(
                            (f) =>
                                new Promise<string>((resolve, reject) => {
                                    const reader = new FileReader();
                                    reader.addEventListener("load", () =>
                                        typeof reader.result === "string"
                                            ? resolve(reader.result)
                                            : reject(new Error("Invalid image data")),
                                    );
                                    reader.addEventListener("error", reject);

                                    reader.readAsDataURL(f);
                                }),
                        ),
                );
                if (added.length !== files.length) {
                    throw Error();
                }
                onChange(Array.from(new Set([...photos, ...added])));
            } catch {
                setError(true);
            } finally {
                setBusy(false);
            }
        },
        [onChange, photos, setBusy],
    );
    const dropPhotos = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            if (!busy) {
                void upload(Array.from(e.dataTransfer.files));
            }
        },
        [busy, upload],
    );
    const cover = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) =>
            reorderListItem({ from: Number(e.currentTarget.value), to: 0 }),
        [reorderListItem],
    );
    const dragIndex = React.useRef<number | null>(null);
    const dragStart = React.useCallback((e: React.DragEvent<HTMLButtonElement>) => {
        dragIndex.current = Number(e.currentTarget.value);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", e.currentTarget.value);
    }, []);
    const dragEnd = React.useCallback(() => {
        dragIndex.current = null;
    }, []);
    const dropPhoto = React.useCallback(
        (e: React.DragEvent<HTMLButtonElement>) => {
            e.preventDefault();
            const from = dragIndex.current;
            const to = Number(e.currentTarget.value);
            if (from !== null && from !== to && from < photos.length) {
                reorderListItem({ from, to });
            }
            dragIndex.current = null;
        },
        [reorderListItem, photos.length],
    );
    const actions = React.useMemo(
        () =>
            photos.map((_, i) => ({
                remove: () => removeListItem(i),
                earlier: () => reorderListItem({ from: i, to: i - 1 }),
                later: () => reorderListItem({ from: i, to: i + 1 }),
            })),
        [photos, removeListItem, reorderListItem],
    );
    return (
        <>
            {" "}
            <b>{t("Gallery", "Галерея", "Галерея")}</b>
            <div
                onDragOver={allowDrop}
                onDrop={dropPhotos}

                className="paper"
            >
                {part && (photos.length || (part.id >= 0 && part.id < 9 && part.revision === 0)) ? (
                    <Photo p={part} thumbnail={false} />
                ) : photos.length ? (
                    <Picture
                        src={photos[0]}
                        thumbnail={false}
                        className="photo"
                        alt={t("Cover", "Обложка", "Обкладинка")}
                    />
                ) : (
                    <Stack align="center" my={50}>
                        <Upload />
                        {t("Drop photos here", "Перетащите фотографии", "Перетягніть фотографії")}
                    </Stack>
                )}
                <FileButton multiple accept="image/png,image/jpeg,image/webp" onChange={upload}>
                    {(button) => (
                        <Button {...button} disabled={busy} my="sm" variant="default">
                            {t("Choose files", "Выбрать файлы", "Вибрати файли")}
                        </Button>
                    )}
                </FileButton>
            </div>
            {error && (
                <p role="alert">
                    {t(
                        "Use PNG, JPEG or WebP",
                        "Выберите PNG, JPEG или WebP",
                        "Виберіть PNG, JPEG або WebP",
                    )}
                </p>
            )}
            <Stack gap="xs">
                {photos.map((src, i) => (
                    <Group key={src} gap="xs" wrap="nowrap">
                        <button
                            type="button"
                            title={t("Make cover", "На обложку", "На обкладинку")}
                            value={i}
                            onClick={cover}
                            draggable
                            onDragStart={dragStart}
                            onDragEnd={dragEnd}
                            onDragOver={allowDrop}
                            onDrop={dropPhoto}
                            aria-label={
                                t("Make cover", "На обложку", "На обкладинку") + " " + (i + 1)
                            }
                        >
                            <Picture
                                draggable={false}
                                width={44}
                                height={44}
                                src={src}
                                alt={String(i + 1)}
                            />
                        </button>
                        <small className="spacer">
                            {i === 0 ? t("Cover", "Обложка", "Обкладинка") : i + 1}
                        </small>
                        {i > 0 && (
                            <Tool
                                icon={ArrowUp}
                                label={
                                    t("Move earlier", "Переместить раньше", "Перемістити раніше") +
                                    " " +
                                    (i + 1)
                                }
                                click={actions[i].earlier}
                            />
                        )}
                        {i < photos.length - 1 && (
                            <Tool
                                icon={ArrowDown}
                                label={
                                    t("Move later", "Переместить позже", "Перемістити пізніше") +
                                    " " +
                                    (i + 1)
                                }
                                click={actions[i].later}
                            />
                        )}
                        <Tool
                            label={
                                t("Remove photo", "Удалить фото", "Видалити фото") + " " + (i + 1)
                            }
                            icon={X}
                            click={actions[i].remove}
                        />
                    </Group>
                ))}
            </Stack>
        </>
    );
}
