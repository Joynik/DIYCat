import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { Trash2, Undo2 } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { dialogTitle } from "./DialogTitle";
import type { Entry } from "./ledger";
import type { Review } from "./removal";
import { Tool, type Translate } from "./ui";

export type AskRemoval = (record: Part | Entry, afterRemoval?: () => void) => void;
const undoLabel = (t: Translate) => t("Undo expense", "Отменить списание", "Скасувати списання");
export function RemoveButton({
    record,
    ask,
    t,
}: {
    record: Part | Entry;
    ask: AskRemoval;
    t: Translate;
}) {
    const expense = "kind" in record && record.kind === "expense";
    const click = React.useCallback(() => ask(record), [ask, record]);
    return (
        <Tool
            label={
                (expense ? undoLabel(t) : t("Delete", "Удалить", "Видалити")) + " · " + record.name
            }
            icon={expense ? Undo2 : Trash2}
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
    const expense = review.kind === "expense";
    const project = review.kind === "project";
    const category = review.kind === "category";
    const title = project
        ? t("Delete project", "Удаление проекта", "Видалення проєкту")
        : category
          ? t("Delete category", "Удаление категории", "Видалення категорії")
          : expense
            ? undoLabel(t)
            : component
              ? t("Delete component", "Удаление компонента", "Видалення компонента")
              : review.kind === "note"
                ? t("Delete note", "Удаление заметки", "Видалення нотатки")
                : t("Delete purchase", "Удаление закупки", "Видалення закупівлі");
    return (
        <Modal
            size={category ? 440 : component ? 480 : 520}
            opened
            centered
            title={dialogTitle(
                review.blocked ? "error" : expense ? "undo" : "remove",
                review.blocked
                    ? t("Cannot delete", "Не удалось удалить", "Не вдалося видалити") +
                          " «" +
                          review.name +
                          "»"
                    : title,
            )}
            onClose={cancel}
            closeOnEscape={!busy}
            closeOnClickOutside={!busy}
            withCloseButton={!busy}
        >
            <Stack className="removalBody" gap={category ? "md" : "xs"}>
                {!review.blocked && (
                    <b>
                        {review.name} · #{review.id}
                    </b>
                )}
                {(project || category) && review.blocked && (
                    <>
                        <p role="alert">
                            {project
                                ? t(
                                      "Expenses still refer to this project.",
                                      "Есть списания по этому проекту.",
                                      "Є списання за цим проєктом.",
                                  )
                                : t(
                                      "Move these subcategories and components first.",
                                      "Сначала переместите подкатегории и компоненты.",
                                      "Спершу перемістіть підкатегорії та компоненти.",
                                  )}
                        </p>
                        {[review.linked, review.cards].map(
                            (items, index) =>
                                items.length > 0 && (
                                    <details
                                        className="linkPanel"
                                        key={index === 0 ? "links" : "cards"}
                                    >
                                        <summary>
                                            {index === 1
                                                ? t("Components", "Компоненты", "Компоненти")
                                                : project
                                                  ? t("Expenses", "Расходы", "Витрати")
                                                  : t(
                                                        "Subcategories",
                                                        "Подкатегории",
                                                        "Підкатегорії",
                                                    )}{" "}
                                            · {items.length}
                                        </summary>
                                        <ul className="dialogLinks">
                                            {items.map((row) => (
                                                <li key={row.id}>
                                                    {row.name} #{row.id}
                                                </li>
                                            ))}
                                        </ul>
                                    </details>
                                ),
                        )}
                    </>
                )}
                {project && !review.blocked && (
                    <p>
                        {t(
                            "Stock and image files stay unchanged.",
                            "Остатки и файлы фотографий не изменятся.",
                            "Залишки та файли фотографій не зміняться.",
                        )}
                    </p>
                )}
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
                            {(["project", "purchase", "expense"] as const).map((kind) => {
                                const rows = review.linked.filter((row) => row.kind === kind);
                                return (
                                    rows.length > 0 && (
                                        <details className="linkPanel" key={kind}>
                                            <summary>
                                                {kind === "project"
                                                    ? t("Projects", "Проекты", "Проєкти")
                                                    : kind === "purchase"
                                                      ? t("Orders", "Заказы", "Замовлення")
                                                      : t("Expenses", "Расходы", "Витрати")}{" "}
                                                · {rows.length}
                                            </summary>
                                            <ul className="dialogLinks">
                                                {rows.map((row) => (
                                                    <li key={row.id}>
                                                        {row.name} #{row.id}
                                                    </li>
                                                ))}
                                            </ul>
                                        </details>
                                    )
                                );
                            })}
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
                {expense && !review.blocked && (
                    <p>
                        {t(
                            "This removes the expense and returns the recorded quantities to stock. The project stays unchanged.",
                            "Запись о списании будет удалена. Компоненты вернутся на склад в списанном количестве. Проект останется без изменений.",
                            "Запис про списання буде видалено. Компоненти повернуться на склад у списаній кількості. Проєкт залишиться без змін.",
                        )}
                    </p>
                )}
                {((expense && !review.blocked) || review.kind === "purchase") &&
                    (review.stock.length ? (
                        <>
                            <small>
                                {t(
                                    "Stock before and after",
                                    "Остаток до и после",
                                    "Залишок до та після",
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
                {review.blocked && !component && !project && !category && (
                    <p role="alert">
                        {expense
                            ? t(
                                  "Cannot return stock. Check the expense and linked components.",
                                  "Не удалось вернуть остатки. Проверьте списание и связанные компоненты.",
                                  "Не вдалося повернути залишки. Перевірте списання й пов’язані компоненти.",
                              )
                            : t(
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
                <Group justify="end" gap="sm" className="dialogActions">
                    <Button data-autofocus variant="default" disabled={busy} onClick={cancel}>
                        {review.blocked
                            ? t("Close", "Закрыть", "Закрити")
                            : t("Cancel", "Отмена", "Скасувати")}
                    </Button>
                    {!review.blocked && (
                        <Button color="red" loading={busy} onClick={confirm}>
                            {expense
                                ? t("Return to stock", "Вернуть на склад", "Повернути на склад")
                                : t("Delete", "Удалить", "Видалити")}
                        </Button>
                    )}
                </Group>
            </Stack>
        </Modal>
    );
}
