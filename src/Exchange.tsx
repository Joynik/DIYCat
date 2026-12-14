import {
    Button,
    FileButton,
    Group,
    Pagination,
    ScrollArea,
    Select,
    Stack,
    Text,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import type { Part } from "./catalog";
import { errorMessage } from "./errors";
import { categoryLabel, type Entry } from "./ledger";
import type { Library } from "./storage";
import type { Translate } from "./ui";

type Preview = {
    csv: string | null;
    token: string;
    rows: { name: string; create?: boolean; line?: number; values: Record<string, string> }[];
};
const pageSize = 20;
export function Exchange({
    uuid,
    parts,
    paths,
    t,
    refresh,
    editing,
    selected,
    initialMode = "products",
}: {
    uuid: string;
    parts: Part[];
    paths: Map<string, Entry[]>;
    t: Translate;
    refresh: (data: Library) => void;
    editing: (active: boolean) => void;
    selected?: number;
    initialMode?: "products" | "card";
}) {
    const [mode, setMode] = React.useState<string>(initialMode);
    const [id, setId] = React.useState(selected ? String(selected) : null);
    const [preview, setPreview] = React.useState<Preview | null>(null);
    const [source, setSource] = React.useState("");
    const [page, setPage] = React.useState(1);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState("");
    const [message, setMessage] = React.useState("");
    const modes = React.useMemo(
        () => [
            { value: "categories", label: t("Categories", "Категории", "Категорії") },
            { value: "products", label: t("Components", "Компоненты", "Компоненти") },
            { value: "card", label: t("Single component", "Одна карточка", "Одна картка") },
        ],
        [t],
    );
    const options = React.useMemo(
        () =>
            parts.map((p) => ({
                label:
                    p.name +
                    " · " +
                    (categoryLabel(paths.get(p.category)) ?? p.category) +
                    " #" +
                    p.id,
                value: String(p.id),
            })),
        [parts, paths],
    );
    const scope = React.useMemo(() => (mode === "card" ? { card: Number(id) } : mode), [mode, id]);
    const reset = React.useCallback(() => {
        setPreview(null);
        setSource("");
        setError("");
        setMessage("");
        setPage(1);
    }, []);
    const chooseMode = React.useCallback(
        (v: string | null) => {
            reset();
            setMode(v ?? "products");
        },
        [reset],
    );
    const chooseCard = React.useCallback(
        (v: string | null) => {
            reset();
            setId(v);
        },
        [reset],
    );
    const run = React.useCallback(
        async (job: () => Promise<void>) => {
            editing(true);
            setBusy(true);
            setError("");
            try {
                await job();
            } catch (e) {
                setError(String(e));
            } finally {
                editing(false);
                setBusy(false);
            }
        },
        [editing],
    );
    const inspect = React.useCallback(
        (file: File | null) => {
            reset();
            void run(async () => {
                let text = null;
                if (file) {
                    if (file.size > 8 * 1024 * 1024 || !file.name.toLowerCase().endsWith(".csv")) {
                        setError("csvSize");
                        return;
                    }
                    try {
                        text = new TextDecoder("utf-8", { fatal: true }).decode(
                            await file.arrayBuffer(),
                        );
                    } catch {
                        setError("csvFormat");
                        return;
                    }
                    setSource(text);
                }
                setPreview(
                    await invoke<Preview>("csv_exchange", { uuid, scope, text, token: null }),
                );
            });
        },
        [run, reset, scope, uuid],
    );
    const showExport = React.useCallback(() => inspect(null), [inspect]);
    const readFile = React.useCallback(
        (file: File | null) => {
            if (file) {
                inspect(file);
            }
        },
        [inspect],
    );
    const commit = React.useCallback(() => {
        if (!preview) {
            return;
        }
        void run(async () => {
            if (preview.csv !== null) {
                if (!(await invoke<boolean>("save_csv", { text: preview.csv }))) {
                    return;
                }
            } else {
                refresh(
                    await invoke<Library>("csv_exchange", {
                        uuid,
                        scope,
                        text: source,
                        token: preview.token,
                    }),
                );
            }
            reset();
            setMessage(
                preview.csv !== null
                    ? t("CSV saved", "CSV сохранён", "CSV збережено")
                    : t("Import complete", "Импорт завершён", "Імпорт завершено"),
            );
        });
    }, [preview, refresh, reset, run, scope, source, t, uuid]);
    const disabled = !uuid || busy || (mode === "card" && !options.some((o) => o.value === id));
    const exporting = preview !== null && preview.csv !== null;
    const added = preview?.rows.filter((r) => r.create).length ?? 0;
    const changed =
        preview?.rows.filter((r) => !r.create && Object.keys(r.values).length > 0).length ?? 0;
    return (
        <ScrollArea className="catalogScroll">
            <main className="workspace">
                <Stack gap="lg">
                    <h1>{t("CSV exchange", "Обмен CSV", "Обмін CSV")}</h1>
                    {!uuid ? (
                        <Text>
                            {t(
                                "Open a local library first.",
                                "Сначала откройте локальную библиотеку.",
                                "Спочатку відкрийте локальну бібліотеку.",
                            )}
                        </Text>
                    ) : (
                        <>
                            <Select
                                label={t("Data", "Данные", "Дані")}
                                data={modes}
                                value={mode}
                                allowDeselect={false}
                                onChange={chooseMode}
                                disabled={busy}
                            />
                            {mode === "card" && (
                                <Select
                                    searchable
                                    label={t("Component", "Компонент", "Компонент")}
                                    data={options}
                                    value={id}
                                    onChange={chooseCard}
                                    disabled={busy}
                                />
                            )}
                            <Text>
                                {t(
                                    "Use UTF-8 CSV. Review all changes before saving. Stock and photos stay in the library.",
                                    "Используйте CSV в UTF-8. Проверьте изменения перед сохранением. Остатки и фото останутся в библиотеке.",
                                    "Використовуйте CSV в UTF-8. Перевірте зміни перед збереженням. Залишки й фото залишаться в бібліотеці.",
                                )}
                            </Text>
                            <Group>
                                <FileButton accept=".csv,text/csv" onChange={readFile}>
                                    {(props) => (
                                        <Button {...props} disabled={disabled}>
                                            {t(
                                                "Preview import",
                                                "Просмотр импорта",
                                                "Перегляд імпорту",
                                            )}
                                        </Button>
                                    )}
                                </FileButton>
                                <Button variant="default" onClick={showExport} disabled={disabled}>
                                    {t("Preview export", "Просмотр экспорта", "Перегляд експорту")}
                                </Button>
                            </Group>
                            {error && <p role="alert">{errorMessage(error, t)}</p>}
                            {message && <output>{message}</output>}
                            {preview && (
                                <>
                                    <Group justify="space-between">
                                        <b>
                                            {exporting
                                                ? t("Export", "Экспорт", "Експорт")
                                                : t("Import", "Импорт", "Імпорт")}{" "}
                                            · {preview.rows.length}
                                        </b>
                                        {!exporting && (
                                            <Text>
                                                {t("New", "Новые", "Нові")} {added} ·{" "}
                                                {t("Updates", "Изменения", "Зміни")} {changed} ·{" "}
                                                {t("Unchanged", "Без изменений", "Без змін")}{" "}
                                                {preview.rows.length - added - changed}
                                            </Text>
                                        )}
                                        <Group>
                                            <Button
                                                variant="default"
                                                disabled={busy}
                                                onClick={reset}
                                            >
                                                {t("Cancel", "Отмена", "Скасувати")}
                                            </Button>
                                            <Button
                                                disabled={
                                                    disabled || (!exporting && !added && !changed)
                                                }
                                                onClick={commit}
                                            >
                                                {exporting
                                                    ? t("Save CSV", "Сохранить CSV", "Зберегти CSV")
                                                    : t(
                                                          "Apply import",
                                                          "Применить импорт",
                                                          "Застосувати імпорт",
                                                      )}
                                            </Button>
                                        </Group>
                                    </Group>
                                    {preview.rows.length > pageSize && (
                                        <Pagination
                                            total={Math.ceil(preview.rows.length / pageSize)}
                                            value={page}
                                            onChange={setPage}
                                        />
                                    )}
                                    {preview.rows
                                        .slice((page - 1) * pageSize, page * pageSize)
                                        .map((row, index) => (
                                            <details
                                                className="position"
                                                key={row.line ?? index}
                                                open={preview.rows.length === 1}
                                            >
                                                <summary>
                                                    {row.line ?? (page - 1) * pageSize + index + 1}{" "}
                                                    · {row.name}{" "}
                                                    {exporting
                                                        ? ""
                                                        : row.create
                                                          ? "＋"
                                                          : Object.keys(row.values).length
                                                            ? "↻"
                                                            : "✓"}
                                                </summary>
                                                {Object.entries(row.values).map(([key, value]) => (
                                                    <div key={key}>
                                                        <b>{key}</b> · {value || "—"}
                                                    </div>
                                                ))}
                                            </details>
                                        ))}
                                </>
                            )}
                        </>
                    )}
                </Stack>
            </main>
        </ScrollArea>
    );
}
