import {
    Button,
    FileButton,
    Group,
    MultiSelect,
    NumberInput,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    Tabs,
    Textarea,
    TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { ArrowDown, ArrowUp, Upload, X } from "lucide-react";
import * as React from "react";
import { useState } from "react";

import { bins, type Part } from "./catalog";
import { Specification } from "./Specifications";
import { defaults, fieldRule, issue, type Rules } from "./specs";
import { Photo, Picture, Tool, type Translate, translate } from "./ui";

const dimensions = ["width", "length", "height"] as const;
const ports = ["I²C", "USB", "SPI", "UART", "GPIO", "PWM"];
const statuses = ["Standard", "Archived"];
function allowDrop(e: React.DragEvent<HTMLElement>) {
    e.preventDefault();
}
export function Editor({
    demoMode,
    part,
    categories,
    fields,
    rules,
    t,
    save,
    cancel,
}: {
    demoMode: boolean;
    part: Part;
    categories: { value: string; label: string }[];
    fields: Record<string, string[]>;
    rules: Map<string, Rules>;
    t: Translate;
    save: (part: Part) => void;
    cancel: () => void;
}) {
    const [tab, setTab] = useState<string | null>("details");
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(false);
    const required = t("Required", "Обязательное поле", "Обов’язкове поле");
    const [submitted, markSubmitted] = useState(false);
    const form = useForm({
        initialValues: { ...part, ...defaults(rules.get(part.category) ?? {}, part) },
        validate: {
            name: (v) => (v.trim() ? null : required),
            category: (v) => (v ? null : required),
        },
    });
    const p = form.values;
    const { setFieldValue, setValues, removeListItem, reorderListItem } = form;
    const props = form.getInputProps;
    const isNew = p.id < 0;
    const opts = (data: string[]) => data.map((value) => ({ value, label: translate(t, value) }));
    const cancelText = t("Cancel", "Отмена", "Скасувати");
    const upload = React.useCallback(
        async (files: File[]) => {
            setBusy(true);
            setError(false);
            try {
                const photos = await Promise.all(
                    files
                        .filter((f) => ["image/jpeg", "image/png", "image/webp"].includes(f.type))
                        .map(
                            (f) =>
                                new Promise<string>((resolve, reject) => {
                                    const reader = new FileReader();
                                    reader.addEventListener("load", () =>
                                        typeof reader.result === "string"
                                            ? resolve(reader.result)
                                            : reject(new Error("Invalid image data")),
                                    );
                                    reader.addEventListener("error", reject);

                                    reader.readAsDataURL(f);
                                }),
                        ),
                );
                if (photos.length !== files.length) {
                    throw Error();
                }
                setFieldValue("photos", (old) => Array.from(new Set([...old, ...photos])));
            } catch {
                setError(true);
            } finally {
                setBusy(false);
            }
        },
        [setFieldValue],
    );
    const changeCategory = React.useCallback(
        (v: string | null) => {
            if (!v || v === p.category) {
                return;
            }
            if (
                Object.values(p.values).some(Boolean) &&
                !confirm(
                    t(
                        "Clear category specifications?",
                        "Очистить характеристики категории?",
                        "Очистити характеристики категорії?",
                    ),
                )
            ) {
                return;
            }
            setValues({ category: v, ...defaults(rules.get(v) ?? {}) });
            markSubmitted(false);
        },
        [setValues, p.category, p.values, t, rules],
    );
    const dropPhotos = React.useCallback(
        (e: React.DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            if (!busy) {
                void upload(Array.from(e.dataTransfer.files));
            }
        },
        [busy, upload],
    );
    const changeLocation = React.useCallback(
        (v: string | null) => setFieldValue("location", v || ""),
        [setFieldValue],
    );
    const dimensionHandlers = React.useMemo(
        () => dimensions.map((k) => (v: number | string) => setFieldValue(k, String(v))),
        [setFieldValue],
    );
    const changeSpec = React.useCallback(
        (key: string, value: string) =>
            setFieldValue("values", (old) => ({ ...old, [key]: value })),
        [setFieldValue],
    );
    const changeUnit = React.useCallback(
        (key: string, value: string) => setFieldValue("units", (old) => ({ ...old, [key]: value })),
        [setFieldValue],
    );
    const cover = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) =>
            reorderListItem("photos", { from: Number(e.currentTarget.value), to: 0 }),
        [reorderListItem],
    );
    const dragIndex = React.useRef<number | null>(null);
    const dragStart = React.useCallback((e: React.DragEvent<HTMLButtonElement>) => {
        dragIndex.current = Number(e.currentTarget.value);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", e.currentTarget.value);
    }, []);
    const dragEnd = React.useCallback(() => {
        dragIndex.current = null;
    }, []);
    const dropPhoto = React.useCallback(
        (e: React.DragEvent<HTMLButtonElement>) => {
            e.preventDefault();
            const from = dragIndex.current;
            const to = Number(e.currentTarget.value);
            if (from !== null && from !== to && from < p.photos.length) {
                reorderListItem("photos", { from, to });
            }
            dragIndex.current = null;
        },
        [reorderListItem, p.photos.length],
    );
    const actions = React.useMemo(
        () =>
            p.photos.map((_, i) => ({
                remove: () => removeListItem("photos", i),
                earlier: () => reorderListItem("photos", { from: i, to: i - 1 }),
                later: () => reorderListItem("photos", { from: i, to: i + 1 }),
            })),
        [p.photos, removeListItem, reorderListItem],
    );
    return (
        <form
            className="editor"
            onSubmit={form.onSubmit(
                (data) => {
                    const invalid = Object.entries(rules.get(data.category) ?? {}).some(
                        ([name, rule]) =>
                            issue(
                                rule,
                                Object.hasOwn(data.values, name) ? data.values[name] : "",
                                t,
                            ),
                    );
                    if (invalid) {
                        markSubmitted(true);
                        setTab("specs");
                        return;
                    }
                    save({ ...data, name: data.name.trim() });
                },
                () => setTab("details"),
            )}
        >
            <Group justify="space-between">
                <h1>
                    {isNew
                        ? t("New component", "Новый компонент", "Новий компонент")
                        : t("Edit component", "Изменить компонент", "Змінити компонент")}
                </h1>
                <Group gap="xs">
                    <Button variant="default" onClick={cancel}>
                        {cancelText}
                    </Button>
                    <Button type="submit" disabled={busy}>
                        {isNew
                            ? t("Create component", "Создать", "Створити")
                            : t("Save changes", "Сохранить", "Зберегти")}
                    </Button>
                </Group>
            </Group>
            <div className="editorBody">
                <section>
                    <Tabs value={tab} onChange={setTab}>
                        <Tabs.List>
                            <Tabs.Tab value="details">
                                {t("Details", "Основное", "Основне")}
                            </Tabs.Tab>
                            <Tabs.Tab value="specs">
                                {t("Specifications", "Характеристики", "Характеристики")}
                            </Tabs.Tab>
                            <Tabs.Tab value="notes">{t("Notes", "Заметки", "Нотатки")}</Tabs.Tab>
                        </Tabs.List>
                        <Tabs.Panel value="details">
                            <Stack mt="md">
                                <TextInput
                                    withAsterisk
                                    label={t("Name", "Название", "Назва")}
                                    {...props("name")}
                                />
                                <TextInput
                                    label={t("Full name", "Полное название", "Повна назва")}
                                    {...props("full")}
                                />
                                <SimpleGrid cols={2}>
                                    <TextInput
                                        label={t("Model", "Модель", "Модель")}
                                        {...props("model")}
                                    />
                                    <TextInput
                                        label={t("Article", "Артикул", "Артикул")}
                                        {...props("article")}
                                    />
                                    <Select
                                        searchable
                                        withAsterisk
                                        label={t("Category", "Категория", "Категорія")}
                                        data={categories}
                                        {...props("category")}
                                        allowDeselect={false}
                                        onChange={changeCategory}
                                    />

                                    <TextInput
                                        label={t("Manufacturer", "Производитель", "Виробник")}
                                        {...props("maker")}
                                    />
                                </SimpleGrid>
                                <SimpleGrid cols={3}>
                                    {dimensions.map((k, i) => (
                                        <NumberInput
                                            key={k}
                                            label={
                                                [
                                                    t("Width", "Ширина", "Ширина"),
                                                    t("Length", "Длина", "Довжина"),
                                                    t("Height", "Высота", "Висота"),
                                                ][i]
                                            }
                                            suffix={t(" mm", " мм", " мм")}
                                            min={0}
                                            hideControls
                                            {...props(k)}
                                            onChange={dimensionHandlers[i]}
                                        />
                                    ))}
                                </SimpleGrid>
                                <Textarea
                                    rows={4}
                                    label={t("Description", "Описание", "Опис")}
                                    {...props("description")}
                                />
                            </Stack>
                        </Tabs.Panel>
                        <Tabs.Panel value="specs">
                            <Stack mt="md">
                                <h2>
                                    {(demoMode ? translate(t, p.category) : p.category) ||
                                        t(
                                            "Choose a category",
                                            "Выберите категорию",
                                            "Оберіть категорію",
                                        )}
                                </h2>
                                <TextInput
                                    maxLength={120}
                                    label={t("Power supply", "Питание", "Живлення")}
                                    {...props("power")}
                                />
                                <MultiSelect
                                    data={ports}
                                    label={t("Interfaces", "Интерфейсы", "Інтерфейси")}
                                    {...props("interfaces")}
                                />
                                {(Object.hasOwn(fields, p.category) ? fields[p.category] : []).map(
                                    (k) => (
                                        <Specification
                                            key={k}
                                            name={k}
                                            label={demoMode ? translate(t, k) : k}
                                            value={Object.hasOwn(p.values, k) ? p.values[k] : ""}
                                            unit={Object.hasOwn(p.units, k) ? p.units[k] : ""}
                                            rule={fieldRule(rules.get(p.category), k)}
                                            change={changeSpec}
                                            changeUnit={changeUnit}
                                            submitted={submitted}
                                            t={t}
                                        />
                                    ),
                                )}
                                <Textarea
                                    rows={3}
                                    label={t(
                                        "Additional specifications",
                                        "Дополнительные характеристики",
                                        "Додаткові характеристики",
                                    )}
                                    {...props("specs")}
                                />
                            </Stack>
                        </Tabs.Panel>
                        <Tabs.Panel value="notes">
                            <Stack mt="md">
                                <TextInput
                                    type="url"
                                    label={t(
                                        "Store link",
                                        "Ссылка на магазин",
                                        "Посилання на магазин",
                                    )}
                                    {...props("storeUrl")}
                                />
                                <Textarea
                                    rows={3}
                                    label={t("Compatibility", "Совместимость", "Сумісність")}
                                    {...props("compatibilityNotes")}
                                />
                                <Textarea
                                    rows={5}
                                    label={t("Notes", "Заметки", "Нотатки")}
                                    {...props("notes")}
                                />
                            </Stack>
                        </Tabs.Panel>
                    </Tabs>
                </section>
                <section>
                    <Stack>
                        <b>{t("Gallery", "Галерея", "Галерея")}</b>
                        <div
                            onDragOver={allowDrop}
                            onDrop={dropPhotos}

                            className="paper"
                        >
                            {p.photos.length || (p.id >= 0 && p.id < 9 && p.revision === 0) ? (
                                <Photo p={p} thumbnail={false} />
                            ) : (
                                <Stack align="center" my={50}>
                                    <Upload />
                                    {t(
                                        "Drop photos here",
                                        "Перетащите фотографии",
                                        "Перетягніть фотографії",
                                    )}
                                </Stack>
                            )}
                            <FileButton
                                multiple
                                accept="image/png,image/jpeg,image/webp"
                                onChange={upload}
                            >
                                {(button) => (
                                    <Button {...button} disabled={busy} my="sm" variant="default">
                                        {t("Choose files", "Выбрать файлы", "Вибрати файли")}
                                    </Button>
                                )}
                            </FileButton>
                        </div>
                        {error && (
                            <p role="alert">
                                {t(
                                    "Use PNG, JPEG or WebP",
                                    "Выберите PNG, JPEG или WebP",
                                    "Виберіть PNG, JPEG або WebP",
                                )}
                            </p>
                        )}
                        <Stack gap="xs">
                            {p.photos.map((src, i) => (
                                <Group key={src} gap="xs" wrap="nowrap">
                                    <button
                                        type="button"
                                        title={t("Make cover", "На обложку", "На обкладинку")}
                                        value={i}
                                        onClick={cover}
                                        draggable
                                        onDragStart={dragStart}
                                        onDragEnd={dragEnd}
                                        onDragOver={allowDrop}
                                        onDrop={dropPhoto}
                                        aria-label={
                                            t("Make cover", "На обложку", "На обкладинку") +
                                            " " +
                                            (i + 1)
                                        }
                                    >
                                        <Picture
                                            draggable={false}
                                            width={44}
                                            height={44}
                                            src={src}
                                            alt={String(i + 1)}
                                        />
                                    </button>
                                    <small className="spacer">
                                        {i === 0 ? t("Cover", "Обложка", "Обкладинка") : i + 1}
                                    </small>
                                    {i > 0 && (
                                        <Tool
                                            icon={ArrowUp}
                                            label={
                                                t(
                                                    "Move earlier",
                                                    "Переместить раньше",
                                                    "Перемістити раніше",
                                                ) +
                                                " " +
                                                (i + 1)
                                            }
                                            click={actions[i].earlier}
                                        />
                                    )}
                                    {i < p.photos.length - 1 && (
                                        <Tool
                                            icon={ArrowDown}
                                            label={
                                                t(
                                                    "Move later",
                                                    "Переместить позже",
                                                    "Перемістити пізніше",
                                                ) +
                                                " " +
                                                (i + 1)
                                            }
                                            click={actions[i].later}
                                        />
                                    )}
                                    <Tool
                                        label={
                                            t("Remove photo", "Удалить фото", "Видалити фото") +
                                            " " +
                                            (i + 1)
                                        }
                                        icon={X}
                                        click={actions[i].remove}
                                    />
                                </Group>
                            ))}
                        </Stack>
                        <Select
                            label={t("Status", "Статус", "Статус")}
                            allowDeselect={false}
                            data={opts(statuses)}
                            {...props("status")}
                        />
                        <Switch
                            label={t("Active", "Активен", "Активний")}
                            {...props("active", { type: "checkbox" })}
                        />
                        <Select
                            searchable
                            clearable
                            data={bins}
                            label={t("Storage location", "Место хранения", "Місце зберігання")}
                            value={p.location || null}
                            onChange={changeLocation}
                        />
                        <b>
                            {t("Stock", "Остаток", "Залишок")} · {p.stock}
                        </b>
                    </Stack>
                </section>
            </div>
        </form>
    );
}
