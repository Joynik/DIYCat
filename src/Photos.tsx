import { Group, Stack } from "@mantine/core";
import * as React from "react";

import type { CardAssets } from "./cardAssets";
import { CardDialog } from "./CardDialog";
import { Picture, type Translate } from "./ui";
export function Photos({
    compact = false,
    photos,
    crops,
    name,
    t,
}: { compact?: boolean; photos: string[]; name: string; t: Translate } & CardAssets) {
    const [zoom, setZoom] = React.useState(false);
    const show = React.useCallback(() => setZoom(true), []);
    const close = React.useCallback(() => setZoom(false), []);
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
            <button
                type="button"
                className="detailZoom"
                aria-label={t("Enlarge photo", "Увеличить фото", "Збільшити фото")}
                onClick={show}
            >
                <Picture
                    className={compact ? "detailPhoto historyPhoto" : "detailPhoto"}
                    crop={crops?.[photos[index] ? index : 0]}
                    src={photos[index] ?? photos[0]}
                    alt={name}
                />
            </button>
            {zoom && (
                <CardDialog opened centered size={880} title={name} onClose={close}>
                    <Picture
                        className="originalPhoto"
                        thumbnail={false}
                        src={photos[index] ?? photos[0]}
                        alt={name}
                    />
                </CardDialog>
            )}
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
                            <Picture
                                src={src}
                                crop={crops?.[i]}
                                width={58}
                                height={58}
                                alt={name + " " + (i + 1)}
                            />
                        </button>
                    ))}
                </Group>
            )}
        </Stack>
    );
}
