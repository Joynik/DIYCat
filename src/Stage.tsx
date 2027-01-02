import { ColorInput, ColorSwatch, Group, Switch, TextInput } from "@mantine/core";
import * as React from "react";

import type { Entry } from "./ledger";
import { status, toneStyle, type Translate, translate } from "./ui";
type Styled = Pick<Entry, "labels" | "colors" | "receipts">;
const colors = [
    "#868e96",
    "#fab005",
    "#fd7e14",
    "#82c91e",
    "#40c057",
    "#e64980",
    "#fa5252",
    "#15aabf",
    "#228be6",
    "#7950f2",
];
const initial: Record<string, string> = {
    received: colors[4],
    ordered: colors[1],
    in_transit: colors[8],
    idea: colors[1],
    planned: colors[1],
    in_progress: colors[8],
    completed: colors[3],
};
function get(source: Record<string, string> | undefined, key: string) {
    return source && Object.hasOwn(source, key) ? source[key] : "";
}
function fallback(key: string, t: Translate) {
    return translate(t, status(key, t));
}
export function stageName(entries: Entry[], kind: string, key: string, t: Translate) {
    const row = entries.find((e) => e.kind === "reference" && e.name === kind);
    return get(row?.labels, key) || fallback(key, t);
}
export function stageColor(entries: Entry[], kind: string, value: string) {
    const row = entries.find((e) => e.kind === "reference" && e.name === kind);
    return get(row?.colors, value) || get(initial, value) || colors[0];
}
export function Stage({
    entries,
    kind,
    value,
    t,
}: {
    entries: Entry[];
    kind: string;
    value: string;
    t: Translate;
}) {
    const row = entries.find((e) => e.kind === "reference" && e.name === kind);
    const backgroundColor = stageColor(entries, kind, value);
    const style = React.useMemo(() => toneStyle(backgroundColor), [backgroundColor]);
    return (
        <span className="stage" style={style} data-tone={value}>
            <ColorSwatch size={10} color={backgroundColor} />
            {get(row?.labels, value) || fallback(value, t)}
        </span>
    );
}
export function StageEditor({
    value,
    draft,
    children,
    change,
    t,
}: {
    value: string;
    draft: Entry;
    children: React.ReactNode;
    change: (patch: Partial<Styled>) => void;
    t: Translate;
}) {
    const color = React.useCallback(
        (v: string) => change({ colors: { ...draft.colors, [value]: v } }),
        [draft, change, value],
    );
    const label = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) =>
            change({ labels: { ...draft.labels, [value]: e.currentTarget.value } }),
        [draft, change, value],
    );
    const receive = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) =>
            change({
                receipts: e.currentTarget.checked
                    ? [...draft.receipts, value]
                    : draft.receipts.filter((key) => key !== value),
            }),
        [draft, change, value],
    );
    return (
        <Group align="end" className="stageFields">
            {children}
            <TextInput
                flex={1}
                disabled={!value}
                label={t("Display name", "Название", "Назва")}
                maxLength={120}
                placeholder={fallback(value, t)}
                value={get(draft.labels, value)}
                onChange={label}
            />
            <ColorInput
                label={t("Color", "Цвет", "Колір")}
                disabled={!value}
                format="hex"
                swatches={colors}
                value={get(draft.colors, value) || get(initial, value) || colors[0]}
                onChange={color}
            />
            {draft.name === "purchases" && (
                <Switch
                    label={t("Adds stock", "Пополняет склад", "Поповнює склад")}
                    disabled={!value || value === "received"}
                    checked={value === "received" || draft.receipts.includes(value)}
                    onChange={receive}
                />
            )}
        </Group>
    );
}
