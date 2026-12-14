import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { Trash2 } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import type { Entry } from "./ledger";
import type { Review } from "./removal";
import { Tool, type Translate } from "./ui";

export type AskRemoval = (record: Part | Entry) => void;
export function RemoveButton({
    record,
    ask,
    t,
}: {
    record: Part | Entry;
    ask: AskRemoval;
    t: Translate;
}) {
    const click = React.useCallback(() => ask(record), [ask, record]);
    return (
        <Tool
            label={t("Delete", "Удалить", "Видалити") + " · " + record.name}
            icon={Trash2}
            click={click}
        />
    );
}
export function RemovalDialog({
    review,
    t,
    cancel,
    confirm,
    busy,
}: {
    review: Review;
    t: Translate;
    cancel: () => void;
    confirm: () => void;
    busy: boolean;
}) {
    const component = review.kind === "component";
    const title = component
        ? t("Delete component", "Удаление компонента", "Видалення компонента")
        : review.kind === "note"
          ? t("Delete note", "Удаление заметки", "Видалення нотатки")
          : t("Delete purchase", "Удаление закупки", "Видалення закупівлі");
    return (
        <Modal
            opened
            centered
            title={title}
            onClose={cancel}
            closeOnEscape={!busy}
            closeOnClickOutside={!busy}
            withCloseButton={!busy}
        >
            <Stack>
                <b>
                    {review.name} · #{review.id}
                </b>
                {component &&
                    (review.linked.length ? (
                        <>
                            <p>
                                {t(
                                    "Remove these links before deleting the component.",
                                    "Сначала уберите компонент из связанных записей.",
                                    "Спочатку приберіть компонент із пов’язаних записів.",
                                )}
                            </p>
                            <ul>
                                {review.linked.map((e) => (
                                    <li key={e.id}>
                                        {e.kind === "project"
                                            ? t("Project", "Проект", "Проєкт")
                                            : e.kind === "expense"
                                              ? t("Expense", "Списание", "Списання")
                                              : t("Purchase", "Закупка", "Закупівля")}{" "}
                                        · {e.name} #{e.id}
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        <p>
                            {t(
                                "The card and its revision history will be deleted. Image files will stay in the library.",
                                "Карточка и её история будут удалены. Файлы фотографий останутся в библиотеке.",
                                "Картку та її історію буде видалено. Файли фотографій залишаться в бібліотеці.",
                            )}
                        </p>
                    ))}
                {review.kind === "purchase" &&
                    (review.stock.length ? (
                        <>
                            <small>
                                {t(
                                    "Stock before and after deletion",
                                    "Остаток до и после удаления",
                                    "Залишок до та після видалення",
                                )}
                            </small>
                            {review.stock.map((row) => (
                                <Group key={row.id} justify="space-between">
                                    <span>{row.name}</span>
                                    <Text fw={600} c={row.after < 0 ? "red" : undefined}>
                                        {row.before} → {row.after}
                                    </Text>
                                </Group>
                            ))}
                        </>
                    ) : (
                        <p>
                            {t(
                                "Stock will stay unchanged.",
                                "Остатки не изменятся.",
                                "Залишки не зміняться.",
                            )}
                        </p>
                    ))}
                {review.blocked && !component && (
                    <p role="alert">
                        {t(
                            "Cannot reverse this receipt. Check stock and recorded expenses.",
                            "Нельзя отменить поступление. Проверьте остатки и списания.",
                            "Не можна скасувати надходження. Перевірте залишки й списання.",
                        )}
                    </p>
                )}
                {!review.blocked && (
                    <p>
                        {t(
                            "This action cannot be undone.",
                            "Это действие нельзя отменить.",
                            "Цю дію не можна скасувати.",
                        )}
                    </p>
                )}
                <Group justify="end">
                    <Button data-autofocus variant="default" disabled={busy} onClick={cancel}>
                        {review.blocked
                            ? t("Close", "Закрыть", "Закрити")
                            : t("Cancel", "Отмена", "Скасувати")}
                    </Button>
                    {!review.blocked && (
                        <Button color="red" loading={busy} onClick={confirm}>
                            {t("Delete", "Удалить", "Видалити")}
                        </Button>
                    )}
                </Group>
            </Stack>
        </Modal>
    );
}
