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
import { Upload, X } from "lucide-react";
import * as React from "react";
import { useState } from "react";

import { bins, type Part } from "./catalog";
import { Photo, Picture, Tool, type Translate, translate } from "./ui";

const dimensions = ["width", "length", "height"] as const;
const ports = ["I²C", "USB", "SPI", "UART", "GPIO", "PWM"];
const statuses = ["Standard", "Archived"];
function allowDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
}
export function Editor({
    demoMode,
    part,
    categories,
    fields,
    t,
    save,
    cancel,
}: {
    demoMode: boolean;
    part: Part;
    categories: string[];
    fields: Record<string, string[]>;
    t: Translate;
    save: (part: Part) => void;
    cancel: () => void;
}) {
    const [tab, setTab] = useState<string | null>("details");
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(false);
    const required = t("Required", "Обязательное поле", "Обов’язкове поле");
    const form = useForm({
        initialValues: part,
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
            setValues({ category: v, values: {} });
        },
        [setValues, p.category, p.values, t],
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
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const { name, value } = e.currentTarget;
            setFieldValue("values", (old) => ({ ...old, [name]: value }));
        },
        [setFieldValue],
    );
    const cover = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) =>
            reorderListItem("photos", { from: Number(e.currentTarget.value), to: 0 }),
        [reorderListItem],
    );
    const removePhotos = React.useMemo(
        () => p.photos.map((_, i) => () => removeListItem("photos", i)),
        [p.photos, removeListItem],
    );
    return (
        <form
            className="editor"
            onSubmit={form.onSubmit(
                (data) => save({ ...data, name: data.name.trim() }),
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
                                        data={demoMode ? opts(categories) : categories}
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
                                <MultiSelect
                                    data={ports}
                                    label={t("Interfaces", "Интерфейсы", "Інтерфейси")}
                                    {...props("interfaces")}
                                />
                                {(Object.hasOwn(fields, p.category) ? fields[p.category] : []).map(
                                    (k) => (
                                        <TextInput
                                            key={k}
                                            label={demoMode ? translate(t, k) : k}
                                            value={p.values[k] || ""}
                                            name={k}
                                            onChange={changeSpec}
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
                            <Textarea
                                mt="md"
                                rows={10}
                                label={t("Notes", "Заметки", "Нотатки")}
                                {...props("notes")}
                            />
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
                        <Group gap="xs">
                            {p.photos.map((src, i) => (
                                <Group key={src} gap={2}>
                                    <button
                                        type="button"
                                        title={t("Make cover", "На обложку", "На обкладинку")}
                                        value={i}
                                        onClick={cover}
                                    >
                                        <Picture
                                            width={44}
                                            height={44}
                                            src={src}
                                            alt={String(i + 1)}
                                        />
                                    </button>
                                    <Tool
                                        label={t("Remove photo", "Удалить фото", "Видалити фото")}
                                        icon={X}
                                        click={removePhotos[i]}
                                    />
                                </Group>
                            ))}
                        </Group>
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
