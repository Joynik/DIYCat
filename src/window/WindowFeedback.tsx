import { Button, Group, Modal } from "@mantine/core";
import { CheckCircle, X } from "lucide-react";
import * as React from "react";

import { dialogTitle } from "../DialogTitle";
import { errorMessage } from "../errors";
import type { Translate } from "../ui";
import type { LibrarySession } from "./useLibrarySession";

export function WindowFeedback({
    session,
    blocked,
    reload,
    undoMove,
    t,
}: {
    session: LibrarySession;
    blocked: boolean;
    reload: () => void;
    undoMove: () => void;
    t: Translate;
}) {
    const { error, clearError, changed, connected, busy, notice, dismiss } = session;
    return (
        <>
            {!!error && (
                <Modal
                    centered
                    opened
                    onClose={clearError}
                    title={dialogTitle("error", t("Operation failed", "Ошибка", "Помилка"))}
                >
                    <p role="alert">{errorMessage(error, t)}</p>
                </Modal>
            )}
            {changed && connected && !busy && (
                <Group component="output" className="libraryUpdate" gap="xs">
                    <span>
                        {blocked
                            ? t(
                                  "Library changed. Finish editing to reload.",
                                  "Библиотека изменилась. Завершите редактирование для обновления.",
                                  "Бібліотека змінилася. Завершіть редагування для оновлення.",
                              )
                            : t(
                                  "Library changed outside DIYCat",
                                  "Библиотека изменена извне",
                                  "Бібліотеку змінено ззовні",
                              )}
                    </span>
                    <Button size="xs" disabled={blocked} onClick={reload}>
                        {t("Reload", "Обновить", "Оновити")}
                    </Button>
                </Group>
            )}
            {notice && !busy && !changed && (
                <output className="successNote">
                    <CheckCircle size={18} />
                    <span className="spacer">{notice.message}</span>
                    {notice.undo && !blocked && (
                        <button type="button" onClick={undoMove}>
                            {t("Undo", "Отменить", "Скасувати")}
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label={t("Close", "Закрыть", "Закрити")}
                        onClick={dismiss}
                    >
                        <X size={16} />
                    </button>
                </output>
            )}
            {busy && <output className="pending">DIYCat…</output>}
        </>
    );
}
