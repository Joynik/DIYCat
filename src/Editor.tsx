import {
    Autocomplete,
    Button,
    Group,
    NumberInput,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    Tabs,
    TagsInput,
    Textarea,
    TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import * as React from "react";
import { useState } from "react";

import { bins, type Part } from "./catalog";
import { Gallery } from "./Gallery";
import { type Entry, reference, statusOptions } from "./ledger";
import { SlugField } from "./SlugField";
import { Specification } from "./Specifications";
import { defaults, fieldRule, issue, normalizeValue, type Rules } from "./specs";
import { stageName } from "./Stage";
import { type Translate, translate } from "./ui";

const dimensions = ["width", "length", "height"] as const;
const ports = ["I²C", "USB", "SPI", "UART", "GPIO", "PWM"];

export function Editor({
    parts,
    entries,
    demoMode,
    part,
    categories,
    fields,
    rules,
    t,
    save,
    cancel,
}: {
    parts: Part[];
    entries: Entry[];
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
    const { setFieldValue, setValues } = form;
    const props = form.getInputProps;
    const setSlug = React.useCallback(
        (value: string) => setFieldValue("slug", value),
        [setFieldValue],
    );
    const setPhotos = React.useCallback(
        (photos: string[]) => setFieldValue("photos", photos),
        [setFieldValue],
    );
    const isNew = p.id < 0;
    const componentStages = React.useMemo(
        () =>
            statusOptions(entries, "components", p.status).map((value) => ({
                value,
                label: stageName(entries, "components", value, t),
            })),
        [entries, p.status, t],
    );
    const cancelText = t("Cancel", "Отмена", "Скасувати");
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
            setValues({
                category: v,
                signBefore: {},
                signAfter: {},
                ...defaults(rules.get(v) ?? {}),
            });
            markSubmitted(false);
        },
        [setValues, p.category, p.values, t, rules],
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
    const signs = React.useMemo(() => reference(entries, "signs"), [entries]);
    const changeSign = React.useCallback(
        (key: string, side: "signBefore" | "signAfter", v: string) =>
            setFieldValue(side, (old) => ({ ...old, [key]: v })),
        [setFieldValue],
    );
    const changeUnit = React.useCallback(
        (key: string, value: string) => setFieldValue("units", (old) => ({ ...old, [key]: value })),
        [setFieldValue],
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
                    const values = Object.fromEntries(
                        Object.entries(data.values).map(([key, value]) => [
                            key,
                            normalizeValue(fieldRule(rules.get(data.category), key), value),
                        ]),
                    );
                    const clean = (map: Record<string, string>) =>
                        Object.fromEntries(
                            Object.entries(map)
                                .filter(([key, v]) => v.trim() && values[key]?.trim())
                                .map(([key, v]) => [key, v.trim()]),
                        );
                    save({
                        ...data,
                        values,
                        signBefore: clean(data.signBefore),
                        signAfter: clean(data.signAfter),
                        name: data.name.trim(),
                    });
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
                                <SlugField row={p} records={parts} change={setSlug} t={t} />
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

                                    <Autocomplete
                                        data={reference(entries, "makers")}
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
                                    {(demoMode
                                        ? translate(t, p.category)
                                        : (categories.find((c) => c.value === p.category)?.label ??
                                          p.category)) ||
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
                                <TagsInput
                                    data={reference(entries, "ports", ports)}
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
                                            signs={signs}
                                            before={
                                                Object.hasOwn(p.signBefore, k)
                                                    ? p.signBefore[k]
                                                    : ""
                                            }
                                            after={
                                                Object.hasOwn(p.signAfter, k) ? p.signAfter[k] : ""
                                            }
                                            changeSign={changeSign}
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
                        <Gallery
                            t={t}
                            part={p}
                            photos={p.photos}
                            onChange={setPhotos}
                            busy={busy}
                            setBusy={setBusy}
                        />
                        <Select
                            label={t("Status", "Статус", "Статус")}
                            allowDeselect={false}
                            data={componentStages}
                            {...props("status")}
                        />
                        <Switch
                            label={t("Active", "Активен", "Активний")}
                            {...props("active", { type: "checkbox" })}
                        />
                        <Select
                            searchable
                            clearable
                            data={Array.from(
                                new Set([
                                    ...reference(entries, "locations", bins),
                                    ...(p.location ? [p.location] : []),
                                ]),
                            )}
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
