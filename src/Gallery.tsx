import { Button, FileButton, Group, Stack } from "@mantine/core";
import { ArrowDown, ArrowUp, Plus, Upload, X } from "lucide-react";
import * as React from "react";

import {
    type CardAssets,
    type Crop,
    dataUrl,
    type GalleryChange,
    reorderFrames,
} from "./cardAssets";
import { CardDialog } from "./CardDialog";
import type { Part } from "./catalog";
import { PhotoCrop } from "./PhotoCrop";
import { Photo, Picture, Tool, type Translate } from "./ui";
function allowDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
}

export function Gallery({
    photos,
    part,
    t,
    onChange: update,
    crops,
    busy,
    setBusy,
}: {
    photos: string[];
    part?: Part;
    t: Translate;
    onChange: (change: GalleryChange) => void;
    crops: CardAssets["crops"];
    busy: boolean;
    setBusy: (busy: boolean) => void;
}) {
    const onChange = React.useCallback(
        (next: string[]) => update(reorderFrames(photos, crops, next)),
        [photos, crops, update],
    );
    const applyCrop = React.useCallback(
        (index: number, value: Crop | null) => {
            const next = photos.map((_, i) => (i === index ? value : (crops?.[i] ?? null)));
            update({ photos, crops: next.some(Boolean) ? next : [] });
        },
        [photos, crops, update],
    );
    const reorderListItem = React.useCallback(
        ({ from, to }: { from: number; to: number }) => {
            if (busy) {
                return;
            }
            const next = [...photos];
            next.splice(to, 0, ...next.splice(from, 1));
            onChange(next);
        },
        [photos, onChange, busy],
    );
    const [pending, removeListItem] = React.useState<number | null>(null);
    const cancel = React.useCallback(() => removeListItem(null), []);
    const confirm = React.useCallback(() => {
        if (pending !== null && !busy) {
            onChange(photos.filter((_, i) => i !== pending));
            cancel();
        }
    }, [pending, photos, onChange, busy, cancel]);
    const [error, setError] = React.useState("");
    const reading = React.useRef(false);
    const upload = React.useCallback(
        async (files: File[]) => {
            if (reading.current || busy || !files.length) {
                return;
            }
            const limit = 36 * 1024 * 1024;
            const invalid = files.filter(
                (file) =>
                    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                    !file.size ||
                    file.size > limit,
            );
            const bytes = photos.reduce(
                (sum, src) => sum + (src.startsWith("data:") ? src.length * 0.75 : 0),
                0,
            );
            if (invalid.length || files.reduce((sum, file) => sum + file.size, bytes) > limit) {
                setError((invalid.length ? invalid : files).map((file) => file.name).join(", "));
                return;
            }
            reading.current = true;
            setBusy(true);
            setError("");
            let current = "";
            try {
                const next = new Set(photos);
                const read = async (index: number): Promise<void> => {
                    const file = files[index];
                    if (!file) {
                        return;
                    }
                    current = file.name;
                    next.add(await dataUrl(file));
                    await read(index + 1);
                };
                await read(0);
                onChange(Array.from(next));
            } catch {
                setError(current);
            } finally {
                reading.current = false;
                setBusy(false);
            }
        },
        [photos, busy, setBusy, onChange],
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
            {pending !== null && photos[pending] && (
                <CardDialog
                    centered
                    opened
                    onClose={cancel}
                    title={
                        t("Remove photo", "Удалить фото", "Видалити фото") +
                        " " +
                        (pending + 1) +
                        "?"
                    }
                >
                    <Stack>
                        <Picture
                            className="detailPhoto"
                            src={photos[pending]}
                            alt={String(pending + 1)}
                        />
                        <Group justify="end">
                            <Button variant="default" onClick={cancel} data-autofocus>
                                {t("Cancel", "Отмена", "Скасувати")}
                            </Button>
                            <Button color="red" disabled={busy} onClick={confirm}>
                                {t("Remove", "Убрать", "Прибрати")}
                            </Button>
                        </Group>
                    </Stack>
                </CardDialog>
            )}

            <div
                onDragOver={allowDrop}
                onDrop={dropPhotos}

                className="paper"
                data-filled={!!photos.length}
            >
                {part && (photos.length || (part.id >= 0 && part.id < 9 && part.revision === 0)) ? (
                    <Photo p={part} />
                ) : photos.length ? (
                    <Picture
                        src={photos[0]}
                        crop={crops?.[0]}

                        className="photo"
                        alt={t("Cover", "Обложка", "Обкладинка")}
                    />
                ) : (
                    <Stack align="center" mt="md" gap="xs">
                        <Upload />
                        {t("Drop photos here", "Перетащите фотографии", "Перетягніть фотографії")}
                    </Stack>
                )}
                <FileButton multiple accept="image/png,image/jpeg,image/webp" onChange={upload}>
                    {(button) => (
                        <Button {...button} disabled={busy} my="sm" variant="default">
                            {photos.length ? (
                                <Plus
                                    aria-label={t("Add photo", "Добавить фото", "Додати фото")}
                                    size={18}
                                />
                            ) : (
                                t("Choose files", "Выбрать файлы", "Вибрати файли")
                            )}
                        </Button>
                    )}
                </FileButton>
            </div>
            {error && (
                <p role="alert">
                    {error} ·
                    {t(
                        "PNG, JPEG or WebP up to 36 MiB total",
                        "PNG, JPEG или WebP суммарно до 36 МиБ",
                        "PNG, JPEG або WebP сумарно до 36 МіБ",
                    )}
                </p>
            )}
            <Stack className="photoList" gap="xs" data-single={photos.length === 1}>
                {photos.map((src, i) => (
                    <Group key={src} gap="xs" wrap="nowrap">
                        <button
                            type="button"
                            title={t("Make cover", "На обложку", "На обкладинку")}
                            value={i}
                            onClick={cover}
                            disabled={busy}
                            draggable={!busy}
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
                                crop={crops?.[i]}
                                width={44}
                                height={44}
                                src={src}
                                alt={String(i + 1)}
                            />
                        </button>
                        <small className="spacer">
                            {i === 0 ? t("Cover", "Обложка", "Обкладинка") : i + 1}
                        </small>
                        <PhotoCrop
                            src={src}
                            index={i}
                            crop={crops?.[i]}
                            t={t}
                            busy={busy}
                            apply={applyCrop}
                        />
                        {i > 0 && (
                            <Tool
                                disabled={busy}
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
                                disabled={busy}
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
                            disabled={busy}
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
