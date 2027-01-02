import { categoryPaths, delta, type Entry, receiptStages } from "./ledger";
import type { Review } from "./removal";
import type { Translate } from "./ui";

export function savedNotice(entry: Entry, entries: Entry[], t: Translate) {
    const fresh = entry.id < 0;
    if (entry.kind === "purchase") {
        const stages = receiptStages(entries);
        const old = entries.find((e) => e.id === entry.id);
        if (delta(entry, stages) && (!old || !delta(old, stages))) {
            const quantity = entry.lines.reduce((sum, l) => sum + l.quantity, 0);
            const name = entry.number || entry.name;
            return t(
                `Order ${name} received · +${quantity} pcs`,
                `Заказ ${name} получен · +${quantity} шт.`,
                `Замовлення ${name} отримано · +${quantity} шт.`,
            );
        }
        return fresh
            ? t("Order created", "Заказ создан", "Замовлення створено")
            : t("Order saved", "Заказ сохранён", "Замовлення збережено");
    }
    if (entry.kind === "project") {
        return fresh
            ? t("Project created", "Проект создан", "Проєкт створено")
            : t("Project saved", "Проект сохранён", "Проєкт збережено");
    }
    if (entry.kind === "expense") {
        return fresh
            ? t("Expense created", "Списание создано", "Списання створено")
            : t("Expense saved", "Списание сохранено", "Списання збережено");
    }
    return t("Saved", "Сохранено", "Збережено");
}

export function removedNotice(review: Review, entries: Entry[], t: Translate) {
    const { kind, name, id, stock } = review;
    switch (kind) {
        case "expense": {
            const count = stock.reduce((sum, row) => sum + row.after - row.before, 0);
            return t(
                `Returned to stock · ${count} pcs`,
                `Возвращено на склад · ${count} шт.`,
                `Повернено на склад · ${count} шт.`,
            );
        }
        case "purchase": {
            const key = entries.find((e) => e.id === id)?.number || name;
            return t(`Order ${key} deleted`, `Заказ ${key} удалён`, `Замовлення ${key} видалено`);
        }
        case "category":
            return t(
                `Category “${name}” deleted`,
                `Категория «${name}» удалена`,
                `Категорію «${name}» видалено`,
            );
        case "project":
            return t(
                `Project “${name}” deleted`,
                `Проект «${name}» удалён`,
                `Проєкт «${name}» видалено`,
            );
        case "note":
            return t("Note deleted", "Заметка удалена", "Нотатку видалено");
        default:
            return t(name + " deleted", name + " удалён", name + " видалено");
    }
}

export function reverseMove(source: Entry, before: Entry[], after: Entry[]) {
    const parent = source.parent ?? null;
    const siblings = Array.from(categoryPaths(before).values(), (path) => path[path.length - 1])
        .filter((e) => (e.parent ?? null) === parent)
        .map((e) => e.id);
    return {
        source: source.id,
        parent,
        siblings,
        revisions: after.filter((e) => e.kind === "category").map((e) => [e.id, e.revision]),
    };
}
