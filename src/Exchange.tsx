import {
    Alert,
    Badge,
    Button,
    FileButton,
    Group,
    Pagination,
    SegmentedControl,
    Select,
    Stack,
    Text,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import { FileSpreadsheet } from "lucide-react";
import * as React from "react";

import type { Part } from "./catalog";
import { errorMessage } from "./errors";
import { categoryLabel, type Entry } from "./ledger";
import type { Library } from "./storage";
import type { Translate } from "./ui";

type Preview = {
    replace?: boolean;
    csv: string | null;
    token: string;
    rows: {
        duplicateArticle?: string;
        name: string;
        create?: boolean;
        line?: number;
        values: Record<string, string>;
    }[];
};
const pageSize = 20;
function previewLabel(key: string, t: Translate) {
    switch (key) {
        case "values":
            return t("Specifications", "Характеристики", "Характеристики");
        case "units":
            return t("Units", "Единицы измерения", "Одиниці вимірювання");
        case "signBefore":
            return t("Leading signs", "Знаки перед числом", "Знаки перед числом");
        case "signAfter":
            return t("Trailing signs", "Знаки после числа", "Знаки після числа");
        default:
            return key;
    }
}
export function Exchange({
    uuid,
    path,
    parts,
    paths,
    t,
    refresh,
    editing,
    selected,
    fixed = false,
    initialMode = "products",
}: {
    uuid: string;
    path: string;
    parts: Part[];
    paths: Map<string, Entry[]>;
    t: Translate;
    refresh: (data: Library) => void;
    editing: (active: boolean) => void;
    selected?: number;
    fixed?: boolean;
    initialMode?: "products" | "card" | "categories";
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
            { value: "products", label: t("Components", "Компоненты", "Компоненти") },
            { value: "categories", label: t("Categories", "Категории", "Категорії") },
            { value: "card", label: t("Single component", "Одна карточка", "Одна картка") },
        ],
        [t],
    );
    const options = React.useMemo(
        () =>
            (mode === "card" ? parts : []).map((p) => ({
                label:
                    p.name +
                    " · " +
                    (categoryLabel(paths.get(p.category)) ?? p.category) +
                    " #" +
                    p.id,
                value: String(p.id),
            })),
        [parts, paths, mode],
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
                    await invoke<Preview>("csv_exchange", { uuid, path, scope, text, token: null }),
                );
            });
        },
        [run, reset, scope, uuid, path],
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
    const switchPreview = React.useCallback(() => {
        if (!preview || preview.csv !== null || mode !== "card") {
            return;
        }
        const replace = !preview.replace;
        void run(async () => {
            const next = await invoke<Preview>("csv_exchange", {
                uuid,
                path,
                scope: replace ? { replace: Number(id) } : scope,
                text: source,
                token: null,
            });
            setPreview({ ...next, replace });
        });
    }, [id, mode, path, preview, run, scope, source, uuid]);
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
                        path,
                        scope: preview.replace ? { replace: Number(id) } : scope,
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
    }, [id, preview, refresh, reset, run, scope, source, t, uuid, path]);
    const disabled = !uuid || busy || (mode === "card" && !options.some((o) => o.value === id));
    const exporting = preview !== null && preview.csv !== null;
    const shared = preview?.rows.filter((row) => row.duplicateArticle) ?? [];
    const added = preview?.rows.filter((r) => r.create).length ?? 0;
    const changed =
        preview?.rows.filter((r) => !r.create && Object.keys(r.values).length > 0).length ?? 0;
    return (
        <Stack gap="lg">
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
                    {!fixed && (
                        <SegmentedControl
                            aria-label={t("Data", "Данные", "Дані")}
                            data={modes}
                            value={mode}
                            onChange={chooseMode}
                            disabled={busy}
                        />
                    )}
                    {!fixed && mode === "card" && (
                        <Select
                            searchable
                            label={t("Component", "Компонент", "Компонент")}
                            data={options}
                            value={id}
                            onChange={chooseCard}
                            disabled={busy}
                        />
                    )}
                    {!preview && (
                        <>
                            <div className="importBox">
                                <FileSpreadsheet size={38} strokeWidth={1.4} />
                                <h2>
                                    {t(
                                        "Review before importing",
                                        "Проверить перед импортом",
                                        "Перевірити перед імпортом",
                                    )}
                                </h2>
                                <small>
                                    {t(
                                        "UTF-8 CSV · up to 8 MB",
                                        "CSV в UTF-8 · до 8 МБ",
                                        "CSV в UTF-8 · до 8 МБ",
                                    )}
                                </small>
                                <FileButton accept=".csv,text/csv" onChange={readFile}>
                                    {(props) => (
                                        <Button {...props} variant="default" disabled={disabled}>
                                            {t(
                                                "Preview import",
                                                "Открыть пример CSV",
                                                "Перегляд імпорту",
                                            )}
                                        </Button>
                                    )}
                                </FileButton>
                            </div>
                            <div className="optionRow">
                                <div>
                                    <b>
                                        {t("Export data", "Выгрузить данные", "Вивантажити дані")}
                                    </b>
                                    <small>
                                        {t(
                                            "Photos and stock stay in the library",
                                            "Фотографии и остатки остаются в библиотеке",
                                            "Фотографії та залишки залишаються в бібліотеці",
                                        )}
                                    </small>
                                </div>
                                <Button variant="default" onClick={showExport} disabled={disabled}>
                                    {t("Preview export", "Просмотр экспорта", "Перегляд експорту")}
                                </Button>
                            </div>
                        </>
                    )}
                    {error && <p role="alert">{errorMessage(error, t)}</p>}
                    {message && (
                        <output>
                            <Badge variant="default">{message}</Badge>
                        </output>
                    )}
                    {preview && (
                        <>
                            {mode === "card" && !exporting && (
                                <Stack gap="xs">
                                    <Text fw={600}>
                                        {preview.replace
                                            ? t(
                                                  "Replace specifications",
                                                  "Замена характеристик",
                                                  "Заміна характеристик",
                                              )
                                            : t(
                                                  "Update listed fields",
                                                  "Обновление по столбцам CSV",
                                                  "Оновлення за стовпцями CSV",
                                              )}
                                    </Text>
                                    <Text>
                                        {preview.replace
                                            ? t(
                                                  "DIYCat will reset omitted specifications, units and signs. Check the changes.",
                                                  "DIYCat сбросит пропущенные характеристики, единицы и знаки. Проверьте изменения.",
                                                  "DIYCat скине пропущені характеристики, одиниці та знаки. Перевірте зміни.",
                                              )
                                            : t(
                                                  "Missing columns keep their values. Empty cells can clear a value.",
                                                  "Отсутствующие столбцы сохраняют значения. Пустая ячейка может очистить значение.",
                                                  "Відсутні стовпці зберігають значення. Порожня клітинка може очистити значення.",
                                              )}
                                    </Text>
                                    <Group>
                                        <Button
                                            variant="default"
                                            onClick={switchPreview}
                                            disabled={busy}
                                        >
                                            {preview.replace
                                                ? t(
                                                      "Keep omitted fields",
                                                      "Сохранить пропущенные поля",
                                                      "Зберегти пропущені поля",
                                                  )
                                                : t(
                                                      "Preview replacement",
                                                      "Предпросмотр замены",
                                                      "Переглянути заміну",
                                                  )}
                                        </Button>
                                    </Group>
                                </Stack>
                            )}
                            {shared.length > 0 && (
                                <Alert
                                    color="yellow"
                                    title={t(
                                        "Shared articles",
                                        "Повторяющиеся артикулы",
                                        "Повторювані артикули",
                                    )}
                                >
                                    {t(
                                        "These cards will stay separate.",
                                        "Карточки останутся раздельными.",
                                        "Картки залишаться окремими.",
                                    )}{" "}
                                    {shared.length} ·{" "}
                                    {shared
                                        .slice(0, 4)
                                        .map((row) => row.name + " (" + row.duplicateArticle + ")")
                                        .join(", ")}
                                    {shared.length > 4 && "…"}
                                </Alert>
                            )}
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
                                    <Button variant="default" disabled={busy} onClick={reset}>
                                        {t("Cancel", "Отмена", "Скасувати")}
                                    </Button>
                                    <Button
                                        disabled={disabled || (!exporting && !added && !changed)}
                                        onClick={commit}
                                    >
                                        {exporting
                                            ? t("Save CSV", "Сохранить CSV", "Зберегти CSV")
                                            : shared.length
                                              ? t(
                                                    "Confirm shared articles and apply",
                                                    "Подтвердить артикулы и применить",
                                                    "Підтвердити артикули й застосувати",
                                                )
                                              : preview.replace
                                                ? t(
                                                      "Apply replacement",
                                                      "Применить замену",
                                                      "Застосувати заміну",
                                                  )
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
                                            {row.line ?? (page - 1) * pageSize + index + 1} ·{" "}
                                            {row.name}{" "}
                                            {row.duplicateArticle && (
                                                <Badge color="yellow">{row.duplicateArticle}</Badge>
                                            )}
                                            {exporting
                                                ? ""
                                                : row.create
                                                  ? "＋"
                                                  : Object.keys(row.values).length
                                                    ? "↻"
                                                    : "✓"}
                                        </summary>
                                        {Object.entries(row.values).map(([key, value]) => (
                                            <div key={key} className="csvValue">
                                                <b>{previewLabel(key, t)}</b>
                                                <div>{value || "—"}</div>
                                            </div>
                                        ))}
                                    </details>
                                ))}
                        </>
                    )}
                </>
            )}
        </Stack>
    );
}
