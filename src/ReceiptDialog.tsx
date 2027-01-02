import { Button, Group, Modal, Stack } from "@mantine/core";
import * as React from "react";

import { type Part, partIndex } from "./catalog";
import { dialogTitle } from "./DialogTitle";
import type { Entry } from "./ledger";
import { Photo, type Translate } from "./ui";
export function ReceiptDialog({
    pending,
    busy,
    abort,
    proceed,
    t,
    parts,
}: {
    pending: Entry;
    busy: boolean;
    abort: () => void;
    proceed: () => void;
    t: Translate;
    parts: Part[];
}) {
    const byId = partIndex(parts);
    const totals = new Map<number, number>();
    for (const { component, quantity } of pending.lines) {
        totals.set(component, (totals.get(component) ?? 0) + quantity);
    }
    return (
        <Modal
            centered
            size={520}
            opened
            title={dialogTitle(
                "receipt",
                [t("Receive order", "Получить заказ", "Отримати замовлення"), pending.number]
                    .filter(Boolean)
                    .join(" ") + "?",
            )}
            onClose={abort}
            closeOnEscape={!busy}
            closeOnClickOutside={!busy}
            withCloseButton={!busy}
        >
            <Stack>
                <b>{pending.group || pending.name}</b>
                <p>
                    {t(
                        "Add these quantities to stock?",
                        "Добавить эти количества на склад?",
                        "Додати ці кількості на склад?",
                    )}
                </p>
                {Array.from(totals, ([component, quantity]) => {
                    const part = byId.get(component);
                    return (
                        <Group className="linkPanel" key={component} justify="space-between">
                            <Group>
                                {part && <Photo p={part} thumbnail />}
                                <span>{part?.name ?? "#" + component}</span>
                            </Group>
                            <b>
                                {part
                                    ? part.stock + " → " + (part.stock + quantity)
                                    : "+" + quantity}
                            </b>
                        </Group>
                    );
                })}
                <Group justify="end">
                    <Button type="button" disabled={busy} variant="default" onClick={abort}>
                        {t("Cancel", "Отмена", "Скасувати")}
                    </Button>
                    <Button type="button" loading={busy} onClick={proceed}>
                        {t("Receive", "Принять", "Прийняти")}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
