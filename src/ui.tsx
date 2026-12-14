import {
    ActionIcon,
    Button,
    createTheme,
    type MantineColorsTuple,
    Modal,
    Tooltip,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import type { LucideIcon } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
export type Translate = (en: string, ru: string, uk: string) => string;
export function theme(hex: string) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const shade = (k: number) =>
        "#" +
        rgb
            .map((v) =>
                Math.round(v * (1 - Math.abs(k)) + 255 * Math.max(k, 0))
                    .toString(16)
                    .padStart(2, "0"),
            )
            .join("");
    const brand: MantineColorsTuple = [
        shade(0.93),
        shade(0.82),
        shade(0.65),
        shade(0.48),
        shade(0.32),
        shade(0.15),
        hex,
        shade(-0.12),
        shade(-0.26),
        shade(-0.4),
    ];
    return createTheme({
        colors: { brand },
        primaryColor: "brand",
        primaryShade: 6,
        autoContrast: true,
        defaultRadius: "md",
        fontFamily: "-apple-system,BlinkMacSystemFont,system-ui,sans-serif",
        components: {
            Modal: Modal.extend({ classNames: { title: "modalTitle" } }),
            Button: Button.extend({ defaultProps: { autoContrast: true } }),
            ActionIcon: ActionIcon.extend({
                defaultProps: { variant: "default", size: "input-sm" },
            }),
        },
    });
}
export function Tool({
    icon: Icon,
    label,
    click,
    on = false,
}: {
    icon: LucideIcon;
    label: string;
    click: () => void;
    on?: boolean;
}) {
    return (
        <Tooltip label={label}>
            <ActionIcon type="button" aria-label={label} onClick={click} data-on={on}>
                <Icon size={18} />
            </ActionIcon>
        </Tooltip>
    );
}
const spritePositions = Array.from({ length: 9 }, (_, id) => ({
    backgroundPosition: (id % 3) * 50 + "% " + Math.floor(id / 3) * 50 + "%",
}));
export function Picture({
    src,
    thumbnail = true,
    ...props
}: React.ImgHTMLAttributes<HTMLImageElement> & { src: string; thumbnail?: boolean }) {
    const image = React.useRef<HTMLImageElement>(null);
    const [loaded, set] = React.useState<{ name: string; url: string }>();
    React.useEffect(() => {
        const node = image.current;
        if (!node || src.startsWith("data:")) {
            return undefined;
        }
        let active = true;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                observer.disconnect();
                void invoke<string>("load_photo", { name: src, thumbnail })
                    .then((url) => active && set({ name: src, url }))
                    .catch(() => {
                        if (active) {
                            node.alt = "◇";
                        }
                    });
            }
        });
        observer.observe(node);
        return () => {
            active = false;
            observer.disconnect();
        };
    }, [src, thumbnail]);
    return (
        <img
            {...props}
            alt={props.alt ?? ""}
            ref={image}
            src={src.startsWith("data:") ? src : loaded?.name === src ? loaded.url : undefined}
        />
    );
}
export const Photo = React.memo(function ComponentImage({
    p,
    thumbnail = true,
}: {
    p: Part;
    thumbnail?: boolean;
}) {
    return p.photos.length ? (
        <Picture thumbnail={thumbnail} className="photo" src={p.photos[0]} alt={p.name} />
    ) : p.id < 9 && p.revision === 0 && p.id >= 0 ? (
        <div aria-hidden="true" className="photo sprite" style={spritePositions[p.id]} />
    ) : (
        <div className="emptyPhoto">◇</div>
    );
});
export const words: Record<string, [string, string]> = {
    Controllers: ["Контроллеры", "Контролери"],
    Sensors: ["Датчики", "Датчики"],
    Power: ["Питание", "Живлення"],
    Displays: ["Дисплеи", "Дисплеї"],
    Lighting: ["Свет", "Світло"],
    Controls: ["Управление", "Керування"],
    Standard: ["Обычный", "Звичайний"],
    Archived: ["Архив", "Архів"],
    Active: ["Активные", "Активні"],
    Inactive: ["Неактивные", "Неактивні"],
    Available: ["В наличии", "У наявності"],
    "Low stock": ["Мало", "Мало"],
    "Out of stock": ["Нет в наличии", "Немає в наявності"],
    Chip: ["Чип", "Чип"],
    "Voltage (V)": ["Напряжение (В)", "Напруга (В)"],
    "Flash (MB)": ["Память (МБ)", "Пам’ять (МБ)"],
    "Temperature (°C)": ["Температура (°C)", "Температура (°C)"],
    "Humidity (%)": ["Влажность (%)", "Вологість (%)"],
    "Pressure (hPa)": ["Давление (гПа)", "Тиск (гПа)"],
    "Input (V)": ["Вход (В)", "Вхід (В)"],
    "Output (V)": ["Выход (В)", "Вихід (В)"],
    Resolution: ["Разрешение", "Роздільність"],
    "Diagonal (in)": ["Диагональ (″)", "Діагональ (″)"],
    Steps: ["Шаги", "Кроки"],
    LEDs: ["Светодиоды", "Світлодіоди"],
};
export function translate(t: Translate, key: string) {
    return Object.hasOwn(words, key) ? t(key, ...words[key]) : key;
}

const states: Record<string, [string, string, string]> = {
    in_transit: ["In transit", "В пути", "У дорозі"],
    ordered: ["Ordered", "Заказано", "Замовлено"],
    received: ["Received", "Получено", "Отримано"],
    idea: ["Idea", "Идея", "Ідея"],
    in_progress: ["In progress", "В работе", "У роботі"],
    planned: ["Planned", "В планах", "Заплановано"],
    completed: ["Completed", "Завершён", "Завершено"],
    archived: ["Archived", "Архив", "Архів"],
};
export function status(value: string, t: Translate) {
    const key = Object.keys(states).find((k) => k === value);
    return key && key in states ? t(...states[key]) : value;
}
