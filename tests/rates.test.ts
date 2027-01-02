import { expect, test } from "bun:test";

import { emptyEntry, emptyLine } from "../src/ledger";
import { orderTotal, rateSource } from "../src/rates";
import { loadPreferences } from "../src/storage";

const rates = { date: "07.01.2027", values: { USD: 400000, EUR: 500000 } };
const ru = (_en: string, russian: string) => russian;

test("report currency changes do not reprice a saved order or double-convert paid amounts", async () => {
    const prefs = await loadPreferences();
    const order = {
        ...emptyEntry("purchase"),
        lines: [
            { ...emptyLine, quantity: 2, currency: "USD", amount: 100, rate: 350000 },
            { ...emptyLine, quantity: 3, currency: "EUR", amount: 500, rate: 420000, paid: 1000 },
        ],
    };
    expect(orderTotal(order, { ...prefs, currency: "USD" }, rates)).toBe("100.00 ₴ · 2.50 USD");
    expect(orderTotal(order, { ...prefs, currency: "EUR" }, rates)).toBe("100.00 ₴ · 2.00 EUR");
    expect(orderTotal(order, { ...prefs, currency: "EUR" }, null)).toBe("100.00 ₴");
    expect(orderTotal(order, { ...prefs, currency: "UAH" }, rates)).toBe("100.00 ₴");
});

test("each currency displays its own source, including cached fallback after clearing a manual rate", async () => {
    const prefs = {
        ...(await loadPreferences()),
        usd: 390000,
        usdSource: "manual",
        eur: 450000,
        eurSource: "Minfin",
    };
    const cached = { ...rates, cached: true };
    expect(rateSource("USD", cached, prefs, ru)).toBe("Вручную");
    expect(rateSource("USD", cached, { ...prefs, usdSource: "" }, ru)).toBe("Настройки");
    expect(rateSource("EUR", cached, prefs, ru)).toBe("Minfin");
    expect(rateSource("USD", cached, { ...prefs, usd: 0 }, ru)).toBe(
        "НБУ 07.01.2027 (сохранённый)",
    );
    expect(rateSource("CNY", rates, prefs, ru)).toBe("НБУ 07.01.2027");
});
