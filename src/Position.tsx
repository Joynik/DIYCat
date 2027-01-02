import {
    Autocomplete,
    Button,
    Group,
    Modal,
    Select,
    SimpleGrid,
    Stack,
    TextInput,
} from "@mantine/core";
import { ArrowLeftRight, Copy, PenLine, Trash2 } from "lucide-react";
import * as React from "react";

import { type Part } from "./catalog";
import { Details, OrderLinks } from "./Details";
import { FixedInput } from "./FixedInput";
import { type Entry, type Line, lineKopecks, reference } from "./ledger";
import { invalidLines, webLink } from "./positions";
import { type Rates, rateSource } from "./rates";
import { Photo, QuantityInput, Tool, type Translate } from "./ui";
const priceColumns = { base: 1, xs: 2 };
const currencies = ["UAH", "USD", "EUR", "CNY"];
export function Position({
    entries,
    rates,
    row: original,
    orderName,
    prefs,
    available,
    part,
    kind,
    t,
    change: commit,
    copy,
    replace,
    remove,
}: {
    entries: Entry[];
    rates: Rates | null;
    row: Line;
    orderName: string;
    prefs: import("./storage").Preferences;
    available: number;
    part: Part;
    kind: Entry["kind"];
    t: Translate;
    change: (change: Partial<Line>) => void;
    copy: (line: Line) => void;
    replace: (line: Line) => void;
    remove: () => void;
}) {
    const [draft, setDraft] = React.useState<Line | null>(null);
    const row = draft ?? original;
    const open = React.useCallback(() => setDraft(original), [original]);
    const close = React.useCallback(() => setDraft(null), []);
    const change = React.useCallback(
        (patch: Partial<Line>) => {
            if (draft) {
                setDraft({ ...draft, ...patch });
            } else {
                commit(patch);
            }
        },
        [draft, commit],
    );
    const sheet = React.useRef<HTMLDivElement>(null);
    const invalid = !webLink(row.url) || !webLink(row.sellerUrl) || invalidLines(kind, [row]);
    const submit = React.useCallback(
        (action: "apply" | "copy" | "replace") => {
            if (!draft || invalid) {
                return;
            }
            const bad = Array.from(sheet.current?.querySelectorAll("input") ?? []).find(
                (input) => !input.validity.valid,
            );
            if (bad) {
                bad.focus();
                return;
            }
            if (action === "copy") {
                copy(draft);
                return;
            }
            if (action === "replace") {
                replace(draft);
            } else {
                commit(draft);
            }
            close();
        },
        [draft, invalid, copy, replace, commit, close],
    );
    const apply = React.useCallback(() => submit("apply"), [submit]);
    const duplicate = React.useCallback(() => submit("copy"), [submit]);
    const swap = React.useCallback(() => submit("replace"), [submit]);
    const purchase = kind === "purchase";
    const price = t("Price and delivery", "Цена и доставка", "Ціна й доставка");
    const quantity = React.useCallback(
        (v: number | string) => change({ quantity: Number(v) }),
        [change],
    );
    const amount = React.useCallback((v: number | null) => change({ amount: v ?? 0 }), [change]);
    const paid = React.useCallback((v: number | null) => change({ paid: v }), [change]);
    const rate = React.useCallback((v: number | null) => change({ rate: v ?? 0 }), [change]);
    const currency = React.useCallback(
        (v: string | null) => {
            if (v) {
                change({
                    currency: v,
                    paid: null,
                    rate: v === "UAH" ? 10000 : (rates?.values[v] ?? 0),
                });
            }
        },
        [change, rates],
    );
    const changeSeller = React.useCallback((seller: string) => change({ seller }), [change]);
    const changeDelivery = React.useCallback((delivery: string) => change({ delivery }), [change]);
    const text = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) =>
            change({ [e.currentTarget.name]: e.currentTarget.value }),
        [change],
    );
    const badUrl = t(
        "Enter an HTTP or HTTPS link",
        "Введите ссылку HTTP или HTTPS",
        "Введіть посилання HTTP або HTTPS",
    );
    return (
        <section className="position">
            <div className="positionData">
                <div className="identity">
                    <Photo p={part} thumbnail />
                    <div>
                        <b>{part.name}</b>
                        <small>{part.location}</small>
                    </div>
                </div>
                <QuantityInput t={t} value={row.quantity} onChange={quantity} />
                <span>
                    {purchase ? (row.amount / 100).toFixed(2) + " " + row.currency : available}
                </span>
                <b data-negative={!purchase && row.quantity > available}>
                    {purchase
                        ? (lineKopecks(row) / 100).toFixed(2) + " ₴"
                        : kind === "project"
                          ? Math.max(0, row.quantity - available) || "—"
                          : available - row.quantity}
                </b>
                <Tool
                    icon={PenLine}
                    label={
                        (purchase ? price : t("Edit", "Изменить", "Змінити")) + " · " + part.name
                    }
                    click={open}
                />
            </div>
            {draft && (
                <Modal
                    opened
                    onClose={close}
                    size={purchase ? "100%" : "lg"}
                    fullScreen={purchase}
                    withOverlay={!purchase}
                    className={purchase ? "purchaseSheet" : undefined}
                    withCloseButton={false}
                    title={purchase ? undefined : part.name}
                    aria-label={purchase ? price : part.name}
                >
                    <div ref={sheet} className={purchase ? "sheetContent" : undefined}>
                        <Group className="editHeader" justify="space-between">
                            {purchase && (
                                <>
                                    <button type="button" onClick={close}>
                                        ‹ {orderName}
                                    </button>
                                    <span>/</span>
                                    <h2 className="spacer">{part.name}</h2>
                                </>
                            )}
                            <Group justify="end">
                                <Button variant="default" onClick={close}>
                                    {t("Cancel", "Отмена", "Скасувати")}
                                </Button>
                                <Button disabled={invalid} onClick={apply}>
                                    {t("Apply", "Применить", "Застосувати")}
                                </Button>
                            </Group>
                        </Group>
                        <div className={purchase ? "formColumns lineDetails" : undefined}>
                            <Stack className={purchase ? "formRail" : undefined}>
                                <Group>
                                    {purchase ? <Photo p={part} /> : null}
                                    <div>
                                        <h2>{part.name}</h2>
                                        <small>
                                            {part.category} · {part.location}
                                        </small>
                                    </div>
                                </Group>
                                <Group justify="space-between">
                                    <b>{t("Quantity", "Количество", "Кількість")}</b>
                                    <QuantityInput t={t} value={row.quantity} onChange={quantity} />
                                </Group>
                                {purchase && (
                                    <Group justify="space-between">
                                        <b>{t("Total", "Сумма", "Сума")}</b>
                                        <h2>{(lineKopecks(row) / 100).toFixed(2)} ₴</h2>
                                    </Group>
                                )}
                                <Group>
                                    <Details part={part} entries={entries} t={t} />
                                    {kind === "purchase" && (
                                        <Tool
                                            icon={Copy}
                                            label={t(
                                                "Copy item",
                                                "Копировать позицию",
                                                "Копіювати позицію",
                                            )}
                                            click={duplicate}
                                            disabled={invalid}
                                        />
                                    )}
                                    <Tool
                                        icon={ArrowLeftRight}
                                        label={t(
                                            "Replace component",
                                            "Заменить компонент",
                                            "Замінити компонент",
                                        )}
                                        click={swap}
                                        disabled={invalid}
                                    />
                                    <Tool
                                        icon={Trash2}
                                        label={t("Remove", "Убрать", "Прибрати")}
                                        click={remove}
                                    />
                                </Group>
                            </Stack>
                            <Stack>
                                {kind === "purchase" && (
                                    <>
                                        <h2>{t("Unit price", "Цена за штуку", "Ціна за штуку")}</h2>
                                        <SimpleGrid cols={priceColumns}>
                                            <FixedInput
                                                t={t}
                                                label={t(
                                                    "Unit price",
                                                    "Цена за шт.",
                                                    "Ціна за шт.",
                                                )}
                                                digits={2}
                                                value={row.amount}
                                                onChange={amount}
                                            />
                                            <Select
                                                label={t("Currency", "Валюта", "Валюта")}
                                                data={currencies}
                                                value={row.currency}
                                                allowDeselect={false}
                                                onChange={currency}
                                            />
                                            <FixedInput
                                                t={t}
                                                label={t("Rate in UAH", "Курс в грн", "Курс у грн")}
                                                digits={4}
                                                disabled={
                                                    row.currency === "UAH" && row.rate === 10000
                                                }
                                                key={row.currency}
                                                value={row.rate}
                                                error={
                                                    row.rate === 0 && typeof row.paid !== "number"
                                                        ? t(
                                                              "Enter a rate or payment",
                                                              "Укажите курс или оплату",
                                                              "Вкажіть курс або оплату",
                                                          )
                                                        : undefined
                                                }
                                                onChange={rate}
                                            />
                                            <FixedInput
                                                t={t}
                                                label={t(
                                                    "Paid per unit · UAH",
                                                    "Уплачено за штуку · грн",
                                                    "Сплачено за штуку · грн",
                                                )}
                                                digits={2}
                                                optional
                                                value={row.paid}
                                                placeholder={(
                                                    lineKopecks({
                                                        ...row,
                                                        quantity: 1,
                                                        paid: null,
                                                    }) / 100
                                                ).toFixed(2)}
                                                onChange={paid}
                                            />
                                        </SimpleGrid>{" "}
                                        {rates?.values[row.currency] && (
                                            <small>
                                                {t(
                                                    "Current equivalent",
                                                    "По текущему курсу",
                                                    "За поточним курсом",
                                                )}{" "}
                                                · {rateSource(row.currency, rates, prefs, t)} ·{" "}
                                                {(
                                                    lineKopecks(
                                                        { ...row, quantity: 1 },
                                                        rates.values,
                                                    ) / 100
                                                ).toFixed(2)}{" "}
                                                ₴
                                            </small>
                                        )}
                                        <OrderLinks line={row} t={t} />
                                        <h2>
                                            {t(
                                                "Seller and delivery",
                                                "Продавец и доставка",
                                                "Продавець і доставка",
                                            )}
                                        </h2>{" "}
                                        <SimpleGrid cols={2}>
                                            <Autocomplete
                                                data={reference(entries, "stores")}
                                                label={t("Seller", "Продавец", "Продавець")}
                                                name="seller"
                                                value={row.seller}
                                                onChange={changeSeller}
                                            />
                                            <TextInput
                                                name="sellerUrl"
                                                error={!webLink(row.sellerUrl) ? badUrl : undefined}
                                                label={t(
                                                    "Seller URL",
                                                    "Ссылка на продавца",
                                                    "Посилання на продавця",
                                                )}
                                                value={row.sellerUrl}
                                                onChange={text}
                                            />
                                            <TextInput
                                                label={t("Product URL", "Ссылка", "Посилання")}
                                                name="url"
                                                error={!webLink(row.url) ? badUrl : undefined}
                                                value={row.url}
                                                onChange={text}
                                            />
                                            <Autocomplete
                                                data={reference(entries, "carriers")}
                                                label={t("Carrier", "Перевозчик", "Перевізник")}
                                                name="delivery"
                                                value={row.delivery}
                                                onChange={changeDelivery}
                                            />
                                            <TextInput
                                                label={t(
                                                    "Tracking number",
                                                    "Трек-номер",
                                                    "Трек-номер",
                                                )}
                                                name="tracking"
                                                value={row.tracking}
                                                onChange={text}
                                            />
                                        </SimpleGrid>
                                    </>
                                )}
                            </Stack>
                        </div>
                    </div>
                </Modal>
            )}
        </section>
    );
}
