import type { Part } from "./catalog";
import type { Translate } from "./ui";
const fields = {
    name: ["Name", "Название", "Назва"],
    full: ["Full name", "Полное название", "Повна назва"],
    model: ["Model", "Модель", "Модель"],
    article: ["Article", "Артикул", "Артикул"],
    slug: ["Slug", "Код URL", "Код URL"],
    maker: ["Manufacturer", "Производитель", "Виробник"],
    category: ["Category", "Категория", "Категорія"],
    location: ["Location", "Место хранения", "Місце зберігання"],
    active: ["Active", "Активен", "Активний"],
    status: ["Status", "Статус", "Статус"],
    favorite: ["Favorite", "Избранное", "Обране"],
    description: ["Description", "Описание", "Опис"],
    notes: ["Notes", "Заметки", "Нотатки"],
    specs: ["Specifications", "Характеристики", "Характеристики"],
    power: ["Power", "Питание", "Живлення"],
    compatibilityNotes: ["Compatibility", "Совместимость", "Сумісність"],
    storeUrl: ["Product link", "Ссылка на товар", "Посилання на товар"],
    width: ["Width", "Ширина", "Ширина"],
    length: ["Length", "Длина", "Довжина"],
    height: ["Height", "Высота", "Висота"],
    interfaces: ["Interfaces", "Интерфейсы", "Інтерфейси"],
    photos: ["Photos", "Фотографии", "Фотографії"],
    crops: ["Crop", "Обрезка", "Обрізання"],
    documents: ["Documents", "Документы", "Документи"],
} satisfies Record<string, [string, string, string]>;
type Field = keyof typeof fields;
const keys = Object.keys(fields).filter((key): key is Field => Object.hasOwn(fields, key));
function format(part: Part, key: Field, t: Translate) {
    if (key === "documents") {
        return part.documents?.map((f) => f.name).join(", ") ?? "";
    }
    if (key === "photos") {
        return part.photos.length ? String(part.photos.length) : "";
    }
    if (key === "crops") {
        return (
            part.crops
                ?.flatMap((c, i) =>
                    c
                        ? [
                              i +
                                  1 +
                                  " · " +
                                  c.left +
                                  "–" +
                                  c.right +
                                  "% × " +
                                  c.top +
                                  "–" +
                                  c.bottom +
                                  "%",
                          ]
                        : [],
                )
                .join(", ") ?? ""
        );
    }
    const v = part[key];
    if (typeof v === "boolean") {
        return v ? t("Yes", "Да", "Так") : t("No", "Нет", "Ні");
    }
    return Array.isArray(v) ? v.join(", ") : v;
}
function attributes(part: Part, key: string) {
    return [part.signBefore, part.values, part.units, part.signAfter]
        .map((map) => (map && Object.hasOwn(map, key) ? map[key] : ""))
        .filter(Boolean)
        .join(" ");
}
export function changes(current: Part, previous: Part | undefined, t: Translate) {
    const result: { id: string; name: string; before: string; after: string }[] = [];
    for (const key of keys) {
        const before = previous ? format(previous, key, t) : "",
            after = format(current, key, t);
        const replaced =
            previous &&
            (key === "documents" || key === "photos") &&
            JSON.stringify(current[key] ?? []) !== JSON.stringify(previous[key] ?? []);
        if (before !== after || replaced) {
            result.push({
                id: key,
                name: t(...fields[key]),
                before,
                after:
                    before === after ? after + " · " + t("Updated", "Изменено", "Змінено") : after,
            });
        }
    }
    for (const key of new Set([
        ...Object.keys(current.values),
        ...Object.keys(previous?.values ?? {}),
        ...Object.keys(current.units),
        ...Object.keys(previous?.units ?? {}),
    ])) {
        const before = previous ? attributes(previous, key) : "",
            after = attributes(current, key);
        if (before !== after) {
            result.push({ id: "spec-" + key, name: key, before, after });
        }
    }
    return result;
}
