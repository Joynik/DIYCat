import {
    ActionIcon,
    Button,
    createTheme,
    type MantineColorsTuple,
    Modal,
    NumberInput,
    type NumberInputHandlers,
    Tooltip,
} from "@mantine/core";
import { type LucideIcon, Minus, Plus } from "lucide-react";
import * as React from "react";

import { Picture } from "./Picture";
export { Picture } from "./Picture";
import type { Part } from "./catalog";
export type Translate = (en: string, ru: string, uk: string) => string;
export function toneStyle(
    color?: string,
): (React.CSSProperties & { "--tone": string }) | undefined {
    return color ? { "--tone": color } : undefined;
}
export function theme(hex: string, lang: string) {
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
        fontFamily: "Arial,sans-serif",
        components: {
            Tooltip: Tooltip.extend({ defaultProps: { openDelay: 300, position: "bottom" } }),
            Modal: Modal.extend({
                defaultProps: {
                    centered: true,
                    closeButtonProps: {
                        "aria-label":
                            lang === "ru"
                                ? "Закрыть окно"
                                : lang === "uk"
                                  ? "Закрити вікно"
                                  : "Close dialog",
                    },
                    radius: "lg",
                    padding: "lg",
                    overlayProps: { color: "#20262e", backgroundOpacity: 0.38 },
                },
                classNames: { title: "modalTitle" },
            }),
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
    on,
    disabled = false,
}: {
    icon: LucideIcon;
    label: string;
    click: () => void;
    on?: boolean;
    disabled?: boolean;
}) {
    return (
        <Tooltip label={label}>
            <ActionIcon
                type="button"
                aria-label={label}
                onClick={click}
                aria-pressed={on}
                disabled={disabled}
                data-on={!!on}
            >
                <Icon size={18} />
            </ActionIcon>
        </Tooltip>
    );
}
const quantityStyles = { input: { textAlign: "center" as const } };
export function QuantityInput({
    t,
    value,
    onChange,
}: {
    t: Translate;
    value: number;
    onChange: (v: number | string) => void;
}) {
    const handlers = React.useRef<NumberInputHandlers | undefined>(undefined);
    const less = React.useCallback(() => handlers.current?.decrement(), []);
    const more = React.useCallback(() => handlers.current?.increment(), []);
    const label = t("Quantity", "Количество", "Кількість");
    const disabled = value <= 1;
    const left = React.useMemo(
        () => (
            <Tool
                icon={Minus}
                label={t("Decrease quantity", "Уменьшить количество", "Зменшити кількість")}
                disabled={disabled}
                click={less}
            />
        ),
        [t, disabled, less],
    );
    const right = React.useMemo(
        () => (
            <Tool
                icon={Plus}
                label={t("Increase quantity", "Увеличить количество", "Збільшити кількість")}
                click={more}
            />
        ),
        [t, more],
    );
    return (
        <NumberInput
            w={112}
            leftSectionWidth={32}
            rightSectionWidth={32}
            styles={quantityStyles}
            aria-label={label}
            handlersRef={handlers}
            hideControls
            min={1}
            allowDecimal={false}
            value={value}
            onChange={onChange}
            leftSection={left}
            rightSection={right}
            leftSectionPointerEvents="all"
            rightSectionPointerEvents="all"
        />
    );
}
const spritePositions = Array.from({ length: 9 }, (_, id) => ({
    backgroundPosition: (id % 3) * 50 + "% " + Math.floor(id / 3) * 50 + "%",
}));
export const Photo = React.memo(function ComponentImage({
    p,
    thumbnail = true,
}: {
    p: Part;
    thumbnail?: boolean;
}) {
    return p.photos.length ? (
        <Picture
            thumbnail={thumbnail}
            className="photo"
            crop={thumbnail ? p.crops?.[0] : null}
            src={p.photos[0]}
            alt={p.name}
        />
    ) : p.id < 9 && p.revision === 0 && p.id >= 0 ? (
        <div aria-hidden="true" className="photo sprite" style={spritePositions[p.id]} />
    ) : (
        <div className="emptyPhoto">◇</div>
    );
});
const words: Record<string, [string, string]> = {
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
    Healthy: ["В норме", "У нормі"],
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
