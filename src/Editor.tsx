import {
    Autocomplete,
    Button,
    Group,
    Modal,
    NumberInput,
    ScrollArea,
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
import { ChevronRight, ClipboardList, Notebook, SlidersHorizontal } from "lucide-react";
import * as React from "react";
import { useState } from "react";

import type { Attachment, GalleryChange } from "./cardAssets";
import type { Part } from "./catalog";
import { Documents } from "./Documents";
import { Gallery } from "./Gallery";
import { type Entry, reference, statusOptions } from "./ledger";
import { BinLocation } from "./Organizer";
import { storageChoices } from "./organizers";
import { SlugField } from "./SlugField";
import { Specification } from "./Specifications";
import {
    defaults,
    fieldRule,
    interfaceField,
    issue,
    normalizeValue,
    type Rules,
    transferFields,
} from "./specs";
import { stageName } from "./Stage";
import { type Translate, translate } from "./ui";

const dimensions = ["width", "length", "height"] as const;
const ports = ["I²C", "USB", "SPI", "UART", "GPIO", "PWM"];

type EditorProps = {
    paths: Map<string, Entry[]>;
    parts: Part[];
    entries: Entry[];
    demoMode: boolean;
    part: Part;
    categories: { value: string; label: string }[];
    fields: Record<string, string[]>;
    rules: Map<string, Rules>;
    t: Translate;
    save: (part: Part, stay: boolean) => void;
    openCsv: () => void;
    cancel: () => void;
};
export function Editor(props: EditorProps) {
    const [tab, setTab] = useState<string | null>("details");
    return (
        <CardForm
            {...props}
            key={props.part.id + "-" + props.part.revision}
            tab={tab}
            setTab={setTab}
        />
    );
}
function CardForm({
    paths,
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
    tab,
    setTab,
    openCsv,
}: EditorProps & { tab: string | null; setTab: (tab: string | null) => void }) {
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
    const [review, setReview] = useState<{ draft: Part; stay: boolean; matches: Part[] } | null>(
        null,
    );
    const cancelReview = React.useCallback(() => setReview(null), []);
    const approve = React.useCallback(() => {
        if (review) {
            setReview(null);
            save(review.draft, review.stay);
        }
    }, [review, save]);
    const [warn, setWarn] = React.useState(false);
    const openCsvGuard = React.useCallback(() => {
        if (form.isDirty()) {
            setWarn(true);
        } else {
            openCsv();
        }
    }, [form, openCsv]);
    const p = form.values;
    const { setFieldValue, setValues } = form;
    const props = form.getInputProps;
    const setSlug = React.useCallback(
        (value: string) => setFieldValue("slug", value),
        [setFieldValue],
    );
    const setPhotos = React.useCallback((patch: GalleryChange) => setValues(patch), [setValues]);
    const setDocuments = React.useCallback(
        (files: Attachment[]) => setFieldValue("documents", files),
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
            const { dropped, ...shared } = transferFields(p, v, paths, rules.get(v) ?? {});
            if (
                dropped.length &&
                !confirm(
                    t(
                        "Remove incompatible fields?",
                        "Убрать несовместимые поля?",
                        "Вилучити несумісні поля?",
                    ) +
                        " " +
                        dropped.join(", "),
                )
            ) {
                return;
            }
            setValues({
                category: v,
                ...shared,
            });
            markSubmitted(false);
        },
        [setValues, p, paths, t, rules],
    );
    const changeLocation = React.useCallback(
        (v: string | null) => setFieldValue("location", v || ""),
        [setFieldValue],
    );
    const general = React.useCallback(() => setTab("details"), [setTab]);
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
        (key: string, value: string) =>
            setFieldValue("units", (old) => {
                const next = { ...old };
                if (value) {
                    next[key] = value;
                } else {
                    delete next[key];
                }
                return next;
            }),
        [setFieldValue],
    );
    return (
        <form
            className="editor"
            onSubmit={form.onSubmit(
                (data, event) => {
                    if (busy) {
                        return;
                    }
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
                    const native = event?.nativeEvent;
                    const trigger = native instanceof SubmitEvent ? native.submitter : null;
                    const draft = {
                        ...data,
                        values,
                        signBefore: clean(data.signBefore),
                        signAfter: clean(data.signAfter),
                        name: data.name.trim(),
                        article: data.article.trim(),
                    };
                    const stay = trigger?.getAttribute("value") === "stay";
                    const article = draft.article.toLowerCase();
                    if (article && (isNew || article !== part.article.trim().toLowerCase())) {
                        const matches = parts.filter(
                            (row) =>
                                row.id !== draft.id && row.article.trim().toLowerCase() === article,
                        );
                        if (matches.length) {
                            setReview({ draft, stay, matches });
                            return;
                        }
                    }
                    save(draft, stay);
                },
                () => setTab("details"),
            )}
        >
            <Group className="editHeader" justify="space-between">
                <button type="button" onClick={cancel} disabled={busy}>
                    ‹ {t("Components", "Компоненты", "Компоненти")}
                </button>
                <span>/</span>
                <h1 className="spacer">
                    {isNew ? t("New component", "Новый компонент", "Новий компонент") : part.name}
                </h1>
                <Group gap="xs">
                    <Button variant="default" disabled={busy} onClick={cancel}>
                        {cancelText}
                    </Button>
                    {!demoMode && !isNew && (
                        <Button variant="default" disabled={busy} onClick={openCsvGuard}>
                            CSV
                        </Button>
                    )}
                    <Button className="primarySave" type="submit" disabled={busy}>
                        {isNew
                            ? t("Create component", "Создать", "Створити")
                            : t("Save changes", "Сохранить", "Зберегти")}
                    </Button>
                    <Button variant="default" type="submit" value="stay" disabled={busy}>
                        {t("Save and continue", "Сохранить и продолжить", "Зберегти й продовжити")}
                    </Button>
                </Group>
            </Group>
            {warn && form.isDirty() && (
                <small role="alert">
                    {t(
                        "Save and continue before opening CSV.",
                        "Нажмите «Сохранить и продолжить» перед открытием CSV.",
                        "Натисніть «Зберегти й продовжити» перед відкриттям CSV.",
                    )}
                </small>
            )}
            <Tabs
                className="editorBody"
                orientation="vertical"
                variant="pills"
                value={tab}
                onChange={setTab}
            >
                <section className="formRail">
                    <Stack className="componentRail">
                        <Gallery
                            t={t}
                            part={p}
                            photos={p.photos}
                            crops={p.crops}
                            onChange={setPhotos}
                            busy={busy}
                            setBusy={setBusy}
                        />
                        <Tabs.List>
                            <Tabs.Tab value="details">
                                <ClipboardList size={18} />
                                {t("Details", "Основное", "Основне")}
                                <ChevronRight size={16} />
                            </Tabs.Tab>
                            <Tabs.Tab value="specs">
                                <SlidersHorizontal size={18} />
                                {t("Specifications", "Характеристики", "Характеристики")}
                                <ChevronRight size={16} />
                            </Tabs.Tab>
                            <Tabs.Tab value="notes">
                                <Notebook size={18} />
                                {t("Notes", "Заметки", "Нотатки")}
                                <ChevronRight size={16} />
                            </Tabs.Tab>
                        </Tabs.List>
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
                            data={storageChoices(entries, p.location)}
                            label={t("Storage location", "Место хранения", "Місце зберігання")}
                            value={p.location || null}
                            onChange={changeLocation}
                        />
                        <BinLocation
                            entries={entries}
                            location={p.location}
                            t={t}
                            connected={!demoMode}
                        />
                        <b>
                            {t("Stock", "Остаток", "Залишок")} · {p.stock}
                        </b>
                    </Stack>
                </section>
                <section>
                    <Tabs.Panel value="details">
                        <Stack>
                            <h2>{t("Details", "Основное", "Основне")}</h2>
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
                                                t("Width, mm", "Ширина, мм", "Ширина, мм"),
                                                t("Length, mm", "Длина, мм", "Довжина, мм"),
                                                t("Height, mm", "Высота, мм", "Висота, мм"),
                                            ][i]
                                        }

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
                        <Stack gap="lg">
                            <h2>{t("Specifications", "Характеристики", "Характеристики")}</h2>
                            <SimpleGrid cols={2}>
                                {" "}
                                <TextInput
                                    maxLength={120}
                                    label={t("Power supply", "Питание", "Живлення")}
                                    {...props("power")}
                                />
                                <TagsInput
                                    data={reference(entries, "ports", ports)}
                                    label={
                                        interfaceField(rules.get(p.category))
                                            ? t(
                                                  "Interface tags",
                                                  "Метки интерфейсов",
                                                  "Мітки інтерфейсів",
                                              )
                                            : t("Interfaces", "Интерфейсы", "Інтерфейси")
                                    }
                                    {...props("interfaces")}
                                />
                            </SimpleGrid>{" "}
                            {!p.category ? (
                                <Stack className="categoryPrompt" align="start">
                                    <b>
                                        {t(
                                            "Choose a category first",
                                            "Сначала выберите категорию",
                                            "Спочатку виберіть категорію",
                                        )}
                                    </b>
                                    <Button variant="default" onClick={general}>
                                        {t(
                                            "Go to details",
                                            "Перейти к «Основное»",
                                            "Перейти до «Основне»",
                                        )}
                                    </Button>
                                </Stack>
                            ) : (
                                <b>
                                    {(demoMode
                                        ? translate(t, p.category)
                                        : (categories.find((c) => c.value === p.category)?.label ??
                                          p.category)) ||
                                        t(
                                            "Choose a category",
                                            "Выберите категорию",
                                            "Оберіть категорію",
                                        )}
                                </b>
                            )}
                            <SimpleGrid cols={2}>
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
                            </SimpleGrid>{" "}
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
                        <Stack gap="lg">
                            <h2>{t("Notes", "Заметки", "Нотатки")}</h2>
                            <SlugField row={p} records={parts} change={setSlug} t={t} />
                            <TextInput
                                type="url"
                                label={t("Store link", "Ссылка на магазин", "Посилання на магазин")}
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
                    <Documents
                        files={p.documents}
                        change={setDocuments}
                        t={t}
                        busy={busy}
                        setBusy={setBusy}
                    />
                </section>
            </Tabs>
            {review && (
                <Modal
                    opened
                    onClose={cancelReview}
                    title={t(
                        "Article already in use",
                        "Артикул уже используется",
                        "Артикул уже використовується",
                    )}
                >
                    <Stack>
                        <b>{review.draft.article}</b>
                        <ScrollArea.Autosize mah="30vh">
                            {review.matches.map((row) => (
                                <div key={row.id}>
                                    #{row.id} · {row.name}
                                </div>
                            ))}
                        </ScrollArea.Autosize>
                        <div>
                            {t(
                                "Use the same article and keep the cards separate?",
                                "Использовать тот же артикул и оставить карточки раздельными?",
                                "Використати той самий артикул і залишити картки окремими?",
                            )}
                        </div>
                        <Group justify="flex-end">
                            <Button variant="default" onClick={cancelReview}>
                                {t(
                                    "Keep editing",
                                    "Продолжить редактирование",
                                    "Продовжити редагування",
                                )}
                            </Button>
                            <Button onClick={approve}>
                                {t(
                                    "Use this article",
                                    "Использовать артикул",
                                    "Використати артикул",
                                )}
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            )}
        </form>
    );
}
