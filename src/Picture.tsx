import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import type { Crop } from "./cardAssets";
import { LibraryIdentity, libraryKey, type Location } from "./libraryIdentity";
const thumbnails = new Map<string, string>();
type Job = {
    viewed: Location;
    src: string;
    crop?: Crop | null;
    clients: Set<(value?: string) => void>;
};
const queue = new Map<string, Job>();
const loading = new Set<string>();
let bytes = 0;
function pump() {
    for (const [name, { viewed, src, crop, clients }] of queue) {
        if (loading.size >= 3) {
            return;
        }
        if (loading.has(name)) {
            continue;
        }
        loading.add(name);
        void invoke<string>("load_photo", { viewed, name: src, crop, thumbnail: true })
            .then((url) => {
                thumbnails.set(name, url);
                bytes += url.length;
                for (const [key, data] of thumbnails) {
                    if (bytes <= 8 * 1024 * 1024 && thumbnails.size <= 96) {
                        break;
                    }
                    thumbnails.delete(key);
                    bytes -= data.length;
                }
                for (const receive of clients) {
                    receive(url);
                }
                return url;
            })
            .catch(() => {
                for (const receive of clients) {
                    receive();
                }
            })
            .finally(() => {
                loading.delete(name);
                queue.delete(name);
                pump();
            });
    }
}
function thumbnailRequest(
    viewed: Location,
    name: string,
    src: string,
    crop: Crop | null | undefined,
    receive: (url?: string) => void,
) {
    const cached = thumbnails.get(name);
    if (cached) {
        receive(cached);
        return undefined;
    }
    const clients = queue.get(name)?.clients ?? new Set<(url?: string) => void>();
    clients.add(receive);
    queue.set(name, { viewed, src, crop, clients });
    pump();
    return () => {
        clients.delete(receive);
        if (!clients.size && !loading.has(name)) {
            queue.delete(name);
        }
    };
}
export function Picture({
    src,
    thumbnail = true,
    preview = false,
    crop,
    ...props
}: React.ImgHTMLAttributes<HTMLImageElement> & {
    src: string;
    thumbnail?: boolean;
    preview?: boolean;
    crop?: Crop | null;
}) {
    const image = React.useRef<HTMLImageElement | HTMLCanvasElement | null>(null);
    const bind = React.useCallback((node: HTMLImageElement | HTMLCanvasElement | null) => {
        image.current = node;
    }, []);
    // Only live slider edits and unsaved images use canvas. Stored thumbnails are cropped
    // at full resolution by Rust before downsampling.
    const cropped = !!crop && (preview || src.startsWith("data:"));
    const remote = thumbnail && !cropped ? crop : null;
    const viewed = React.useContext(LibraryIdentity);
    const key = src.startsWith("data:")
        ? src
        : JSON.stringify([libraryKey(viewed), src, thumbnail, remote]);
    const [loaded, set] = React.useState<{ name: string; url: string }>();
    React.useEffect(() => {
        const node = image.current;
        if (
            !viewed ||
            !node ||
            cropped !== node instanceof HTMLCanvasElement ||
            src.startsWith("data:")
        ) {
            return undefined;
        }
        let active = true;
        let cancel: (() => void) | undefined;
        const observer = new IntersectionObserver((entries) => {
            if (active && entries.some((e) => e.isIntersecting)) {
                observer.disconnect();
                if (thumbnail) {
                    cancel = thumbnailRequest(viewed, key, src, remote, (url) => {
                        if (!active) {
                            return;
                        }
                        if (url) {
                            set({ name: key, url });
                        } else {
                            node.setAttribute("aria-label", "◇");
                        }
                    });
                    return;
                }
                void invoke<string>("load_photo", { viewed, name: src, thumbnail })
                    .then((url) => active && set({ name: key, url }))
                    .catch(() => {
                        if (active) {
                            node.setAttribute("aria-label", "◇");
                        }
                    });
            }
        });
        observer.observe(node);
        return () => {
            active = false;
            cancel?.();
            observer.disconnect();
        };
    }, [src, thumbnail, cropped, key, remote, viewed]);
    const url = src.startsWith("data:") ? src : loaded?.name === key ? loaded.url : undefined;
    const size = React.useMemo<React.CSSProperties>(
        () => ({ width: props.width, height: props.height, objectFit: "contain" }),
        [props.width, props.height],
    );
    const source = React.useRef<HTMLImageElement | null>(null);
    React.useLayoutEffect(() => {
        if (!cropped || !url) {
            return undefined;
        }
        const photo = new Image();
        photo.src = url;
        source.current = photo;
        return () => {
            source.current = null;
        };
    }, [cropped, url]);
    React.useLayoutEffect(() => {
        const canvas = image.current;
        if (!cropped || !crop || !(canvas instanceof HTMLCanvasElement)) {
            return undefined;
        }
        canvas.width = 1;
        if (!url) {
            return undefined;
        }
        const photo = source.current;
        if (!photo) {
            return undefined;
        }
        const draw = () => {
            const x = photo.naturalWidth / 100,
                y = photo.naturalHeight / 100;
            const w = (crop.right - crop.left) * x,
                h = (crop.bottom - crop.top) * y;
            const scale = Math.min(1, 640 / Math.max(w, h));
            canvas.width = Math.max(1, Math.round(scale * w));
            canvas.height = Math.max(1, Math.round(scale * h));
            canvas
                .getContext("2d")
                ?.drawImage(
                    photo,
                    crop.left * x,
                    crop.top * y,
                    w,
                    h,
                    0,
                    0,
                    canvas.width,
                    canvas.height,
                );
        };
        if (photo.complete && photo.naturalWidth) {
            draw();
        } else {
            photo.addEventListener("load", draw);
        }
        return () => photo.removeEventListener("load", draw);
    }, [url, crop, cropped]);
    if (cropped) {
        return (
            <canvas aria-label={props.alt} className={props.className} ref={bind} style={size} />
        );
    }
    return <img {...props} alt={props.alt ?? ""} ref={bind} src={url} />;
}
