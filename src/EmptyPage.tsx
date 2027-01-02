import { Button, Group, ScrollArea } from "@mantine/core";
import * as React from "react";

import { BrowseHeader, PageTitle } from "./Browse";
const art = ["overview", "components", "categories", "projects", "purchases", "expenses", "notes"];
import type { Translate } from "./ui";

export function EmptyPage({
    page,
    t,
    action,
    title,
    hasCategory,
    needsProject,
    openCsv,
}: {
    page: number;
    t: Translate;
    action: () => void;
    title: string;
    hasCategory?: boolean;
    needsProject?: boolean;
    openCsv?: () => void;
}) {
    const prompts = [
        t(
            "Your library is empty",
            "В библиотеке пока нет записей",
            "У бібліотеці поки немає записів",
        ),
        hasCategory
            ? t("Add your first component", "Добавьте первый компонент", "Додайте перший компонент")
            : t(
                  "Create a category first",
                  "Сначала создайте категорию",
                  "Спочатку створіть категорію",
              ),
        t("Create your first category", "Создайте первую категорию", "Створіть першу категорію"),
        t("Start a project", "Создайте первый проект", "Створіть перший проєкт"),
        t("Record your first purchase", "Добавьте первую закупку", "Додайте першу закупівлю"),
        needsProject
            ? t("Create a project first", "Сначала создайте проект", "Спочатку створіть проєкт")
            : t(
                  "Record a project expense",
                  "Добавьте расход по проекту",
                  "Додайте витрату на проєкт",
              ),
        t("Write your first note", "Создайте первую заметку", "Створіть першу нотатку"),
    ];
    const hints = [
        t(
            "Start with a category, then add components to track stock here.",
            "Создайте категорию и добавьте компоненты, чтобы увидеть остатки на складе.",
            "Створіть категорію та додайте компоненти. Тут з’являться залишки на складі.",
        ),
        t(
            "Categories define which specifications appear on each card.",
            "Категория определяет набор характеристик в карточке компонента.",
            "Категорія визначає набір характеристик у картці.",
        ),
        t(
            "Group similar parts and define their shared fields.",
            "Объедините похожие детали и задайте им общие характеристики.",
            "Об’єднайте схожі деталі й задайте спільні характеристики.",
        ),
        t(
            "Plan the parts list and attach photos. Planning leaves stock unchanged.",
            "Добавьте фото и составьте список деталей. Планирование не меняет остатки.",
            "Складіть список деталей і додайте фото. Під час планування залишки не змінюються.",
        ),
        t(
            "Received purchases increase stock.",
            "Когда вы отметите заказ полученным, детали поступят на склад.",
            "Отримані закупівлі поповнюють склад.",
        ),
        t(
            "Choose a project and the parts you used.",
            "Выберите проект и укажите, какие детали вы использовали.",
            "Виберіть проєкт і вкажіть використані деталі.",
        ),
        t(
            "Keep wiring tips and test results here.",
            "Запишите распиновку платы, размеры корпуса или результаты замеров.",
            "Занотовуйте схеми підключення й результати перевірок.",
        ),
    ];
    const actions = [
        t("Go to categories", "Перейти к категориям", "Перейти до категорій"),
        hasCategory
            ? t("Add component", "Добавить компонент", "Додати компонент")
            : t("Go to categories", "Перейти к категориям", "Перейти до категорій"),
        t("Create category", "Создать категорию", "Створити категорію"),
        t("Create project", "Создать проект", "Створити проєкт"),
        t("Add order", "Добавить заказ", "Додати замовлення"),
        needsProject
            ? t("Go to projects", "Перейти к проектам", "Перейти до проєктів")
            : t("Add expense", "Добавить расход", "Додати витрату"),
        t("New note", "Создать заметку", "Створити нотатку"),
    ];
    return (
        <main className="browse emptyPage">
            <BrowseHeader>
                <PageTitle title={title} />
            </BrowseHeader>
            <ScrollArea className="emptyBody" type="auto">
                <section className="blankSlate">
                    <img src={"/empty/" + art[page] + ".svg"} alt="" width={280} height={184} />
                    <h2>{prompts[page]}</h2>
                    <p>{hints[page]}</p>
                    <Group justify="center">
                        <Button onClick={action}>{actions[page]}</Button>
                        {openCsv && (
                            <Button variant="default" onClick={openCsv}>
                                {t("CSV import", "Импорт CSV", "Імпорт CSV")}
                            </Button>
                        )}
                    </Group>
                </section>
            </ScrollArea>
        </main>
    );
}
