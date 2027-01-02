import { Button, Group, Modal, Select, Stack } from "@mantine/core";
import { FolderInput, GripVertical } from "lucide-react";
import * as React from "react";

import { dialogTitle } from "./DialogTitle";
import {
    categoryLabel,
    type CategoryMove,
    type Entry,
    type Placement,
    planCategoryMove,
} from "./ledger";
import { Tool, type Translate } from "./ui";

const format = "application/x-diycat-category";
function position(event: React.DragEvent<HTMLDivElement>): Placement {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - box.top) / box.height;
    return ratio < 0.3 ? "before" : ratio > 0.7 ? "after" : "inside";
}
export function CategoryRow({
    entry,
    paths,
    entries,
    save,
    t,
    children,
}: {
    entry: Entry;
    paths: Map<string, Entry[]>;
    entries: Entry[];
    save: (move: CategoryMove) => void;
    t: Translate;
    children: React.ReactNode;
}) {
    const [opened, show] = React.useState(false);
    const [target, choose] = React.useState<string | null>(null);
    const [place, setPlace] = React.useState<Placement>("inside");
    const [edge, mark] = React.useState("");
    const close = React.useCallback(() => show(false), []);
    const open = React.useCallback(() => {
        choose(null);
        setPlace("inside");
        show(true);
    }, []);
    const options = React.useMemo(
        () =>
            opened
                ? [
                      { value: "root", label: t("Top level", "Верхний уровень", "Верхній рівень") },
                      ...Array.from(paths.values())
                          .filter((path) => !path.some((row) => row.id === entry.id))
                          .map((path) => ({
                              value: String(path.at(-1)?.id),
                              label: categoryLabel(path) ?? "",
                          })),
                  ]
                : [],
        [opened, paths, entry.id, t],
    );
    const positions = React.useMemo(
        () => [
            { value: "before", label: t("Before", "Перед", "Перед") },
            {
                value: "inside",
                label: t("Inside · last child", "Внутрь · в конец", "Всередину · у кінець"),
            },
            { value: "after", label: t("After", "После", "Після") },
        ],
        [t],
    );
    const select = React.useCallback((value: string | null) => {
        if (value === "before" || value === "after" || value === "inside") {
            setPlace(value);
        }
    }, []);
    const move = React.useCallback(
        (source: number, to: number | null, where: Placement) => {
            const plan = planCategoryMove(entries, source, to, where);
            if (plan) {
                save(plan);
            }
        },
        [entries, save],
    );
    const submit = React.useCallback(() => {
        if (target) {
            close();
            move(
                entry.id,
                target === "root" ? null : Number(target),
                target === "root" ? "inside" : place,
            );
        }
    }, [close, entry.id, move, place, target]);
    const start = React.useCallback(
        (e: React.DragEvent<HTMLSpanElement>) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(format, String(entry.id));
        },
        [entry.id],
    );
    const over = React.useCallback((e: React.DragEvent<HTMLDivElement>) => {
        if (e.dataTransfer.types.includes(format)) {
            e.preventDefault();
            mark(position(e));
        }
    }, []);
    const leave = React.useCallback(() => mark(""), []);
    const drop = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            leave();
            const source = e.dataTransfer.getData(format);
            if (source) {
                e.preventDefault();
                move(Number(source), entry.id, position(e));
            }
        },
        [entry.id, leave, move],
    );
    const title =
        t("Move category", "Переместить категорию", "Перемістити категорію") + " · " + entry.name;
    return (
        <div
            className="recordActions"
            data-edge={edge}
            onDragOver={over}
            onDragLeave={leave}
            onDrop={drop}
        >
            <span
                className="dragHandle"
                draggable
                onDragStart={start}
                onDragEnd={leave}
                title={t(
                    "Drag to the top, center or bottom of a category",
                    "Перетащите на верх, середину или низ категории",
                    "Перетягніть на верх, середину або низ категорії",
                )}
            >
                <GripVertical size={18} />
            </span>
            {children}
            <Tool icon={FolderInput} label={title} click={open} />
            {opened && (
                <Modal
                    centered
                    size={440}
                    opened
                    title={dialogTitle("move", title)}
                    onClose={close}
                >
                    <Stack>
                        <Select
                            searchable
                            label={t("Destination", "Куда переместить", "Куди перемістити")}
                            data={options}
                            value={target}
                            onChange={choose}
                        />
                        {target && target !== "root" && (
                            <Select
                                label={t("Position", "Положение", "Розташування")}
                                data={positions}
                                value={place}
                                onChange={select}
                                allowDeselect={false}
                            />
                        )}
                        <small>
                            {t(
                                "Subcategories move with this category. Inherited fields may change.",
                                "Подкатегории переместятся вместе с категорией. Наследуемые поля могут измениться.",
                                "Підкатегорії перемістяться разом із категорією. Успадковані поля можуть змінитися.",
                            )}
                        </small>
                        <Group justify="end">
                            <Button variant="default" onClick={close}>
                                {t("Cancel", "Отмена", "Скасувати")}
                            </Button>
                            <Button disabled={!target} onClick={submit}>
                                {t("Move", "Переместить", "Перемістити")}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
        </div>
    );
}
