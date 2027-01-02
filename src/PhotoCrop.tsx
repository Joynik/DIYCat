import { Button, Group, RangeSlider, Stack, Text } from "@mantine/core";
import { Crop as CropIcon, RotateCcw } from "lucide-react";
import * as React from "react";

import { type Crop, frame, fullFrame } from "./cardAssets";
import { CardDialog } from "./CardDialog";
import { Picture, Tool, type Translate } from "./ui";

type Props = {
    src: string;
    index: number;
    crop?: Crop | null;
    t: Translate;
    busy: boolean;
    apply: (index: number, value: Crop | null) => void;
};
export function PhotoCrop({ src, index, crop, t, busy, apply }: Props) {
    const [draft, set] = React.useState<Crop | null>(null);
    const open = React.useCallback(() => set(crop ?? fullFrame), [crop]);
    const close = React.useCallback(() => set(null), []);
    const reset = React.useCallback(() => set(fullFrame), []);
    const save = React.useCallback(() => {
        if (draft) {
            apply(index, frame(draft));
            close();
        }
    }, [draft, apply, index, close]);
    const horizontal = React.useCallback(
        ([left, right]: [number, number]) => set((old) => old && { ...old, left, right }),
        [],
    );
    const vertical = React.useCallback(
        ([top, bottom]: [number, number]) => set((old) => old && { ...old, top, bottom }),
        [],
    );
    const title = t("Crop photo", "Обрезать фото", "Обрізати фото") + " " + (index + 1);
    const original = t("Full photo", "Полное фото", "Повне фото");
    const preview = t("Preview", "Результат", "Результат");
    const xRange = React.useMemo<[number, number]>(
        () => [draft?.left ?? 0, draft?.right ?? 100],
        [draft?.left, draft?.right],
    );
    const yRange = React.useMemo<[number, number]>(
        () => [draft?.top ?? 0, draft?.bottom ?? 100],
        [draft?.top, draft?.bottom],
    );
    const outline = React.useMemo(
        () =>
            draft
                ? {
                      inset: [draft.top, 100 - draft.right, 100 - draft.bottom, draft.left]
                          .map((x) => x + "%")
                          .join(" "),
                  }
                : undefined,
        [draft],
    );
    return (
        <>
            <Tool icon={CropIcon} label={title} click={open} disabled={busy} on={!!crop} />
            {draft && (
                <CardDialog centered opened onClose={close} size={880} title={title}>
                    <Stack>
                        <div className="cropLayout">
                            <Stack gap="xs">
                                <Text fw={600}>{original}</Text>
                                <div className="cropBoard">
                                    <div className="cropBounds">
                                        <Picture thumbnail={false} src={src} alt={original} />
                                        <span style={outline} />
                                    </div>
                                </div>
                            </Stack>
                            <Stack gap="sm">
                                <Text fw={600}>{preview}</Text>
                                <div className="cropBoard">
                                    <Picture
                                        className="cropPreview"
                                        preview
                                        src={src}
                                        alt={preview}
                                        crop={draft}
                                    />
                                </div>

                                <Text size="sm">
                                    {t(
                                        "Only previews change. Enlarge the photo to see the full image.",
                                        "Обрезка меняет миниатюры. При увеличении видно всё фото.",
                                        "Обрізання змінює мініатюри. При збільшенні видно все фото.",
                                    )}
                                </Text>
                                <Stack gap="xs">
                                    <Text size="sm" fw={600}>
                                        {t("Horizontal", "По горизонтали", "По горизонталі")} ·{" "}
                                        {draft.left}–{draft.right}%
                                    </Text>
                                    <RangeSlider
                                        value={xRange}
                                        onChange={horizontal}
                                        minRange={5}
                                        label={null}
                                        thumbFromLabel={t("Left", "Слева", "Ліворуч")}
                                        thumbToLabel={t("Right", "Справа", "Праворуч")}
                                    />
                                </Stack>
                                <Stack gap="xs">
                                    <Text size="sm" fw={600}>
                                        {t("Vertical", "По вертикали", "По вертикалі")} ·{" "}
                                        {draft.top}–{draft.bottom}%
                                    </Text>
                                    <RangeSlider
                                        value={yRange}
                                        onChange={vertical}
                                        minRange={5}
                                        label={null}
                                        thumbFromLabel={t("Top", "Сверху", "Згори")}
                                        thumbToLabel={t("Bottom", "Снизу", "Знизу")}
                                    />
                                </Stack>
                            </Stack>
                        </div>
                        <Group justify="space-between">
                            <Tool
                                icon={RotateCcw}
                                click={reset}
                                label={t("Reset crop", "Сбросить", "Скинути")}
                            />
                            <Group>
                                <Button variant="default" onClick={close}>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button onClick={save}>
                                    {t("Apply", "Применить", "Застосувати")}
                                </Button>
                            </Group>
                        </Group>
                    </Stack>
                </CardDialog>
            )}
        </>
    );
}
