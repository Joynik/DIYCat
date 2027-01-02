import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import * as React from "react";

import { moveNote } from "./ledger";
import { Tool, type Translate } from "./ui";

function below(event: React.DragEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY >= rect.top + rect.height / 2;
}
export function SortRow<T extends { id: number; name: string }>({
    rows,
    index,
    save,
    t,
    scope = "notes",
    children,
}: {
    rows: T[];
    index: number;
    save: (notes: T[]) => void;
    t: Translate;
    scope?: string;
    children: React.ReactNode;
}) {
    const format = "application/x-diycat-" + scope;
    const { id, name } = rows[index];
    const [edge, mark] = React.useState("");
    const start = React.useCallback(
        (e: React.DragEvent<HTMLSpanElement>) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(format, String(id));
        },
        [id, format],
    );
    const over = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            if (e.dataTransfer.types.includes(format)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                mark(below(e) ? "bottom" : "top");
            }
        },
        [format],
    );
    const leave = React.useCallback(() => mark(""), []);
    const move = React.useCallback(
        (source: number, gap: number) => {
            const next = moveNote(rows, source, gap);
            if (next !== rows) {
                save(next);
            }
        },
        [rows, save],
    );
    const drop = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            leave();
            const source = e.dataTransfer.getData(format);
            if (source) {
                e.preventDefault();
                move(Number(source), index + Number(below(e)));
            }
        },
        [index, leave, move, format],
    );
    const up = React.useCallback(() => move(id, index - 1), [id, index, move]);
    const down = React.useCallback(() => move(id, index + 2), [id, index, move]);
    return (
        <div
            className="recordActions"
            data-edge={edge}
            onDragOver={over}
            onDragLeave={leave}
            onDrop={drop}
        >
            {rows.length > 1 && (
                <span
                    className="dragHandle"
                    draggable
                    onDragStart={start}
                    onDragEnd={leave}
                    title={t(
                        "Drag to reorder",
                        "Перетащите для изменения порядка",
                        "Перетягніть для зміни порядку",
                    )}
                >
                    <GripVertical size={18} />
                </span>
            )}
            {children}
            <Tool
                icon={ArrowUp}
                disabled={index === 0}
                label={t("Move up", "Выше", "Вище") + " · " + name}
                click={up}
            />
            <Tool
                icon={ArrowDown}
                disabled={index === rows.length - 1}
                label={t("Move down", "Ниже", "Нижче") + " · " + name}
                click={down}
            />
        </div>
    );
}
