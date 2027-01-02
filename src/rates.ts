import { type Entry, total } from "./ledger";
import type { Preferences } from "./storage";
import type { Translate } from "./ui";
export function rateSource(code: string, rates: Rates, prefs: Preferences, t: Translate) {
    if ((code === "USD" && prefs.usd) || (code === "EUR" && prefs.eur)) {
        const source = code === "USD" ? prefs.usdSource : prefs.eurSource;
        return source
            ? source.replace("manual", t("Manual", "Вручную", "Вручну"))
            : t("Settings", "Настройки", "Налаштування");
    }
    return (
        t("NBU", "НБУ", "НБУ") +
        " " +
        rates.date +
        (rates.cached ? t(" (cached)", " (сохранённый)", " (збережений)") : "")
    );
}
export type Rates = { date: string; cached?: boolean; values: Record<string, number> };
export function orderTotal(order: Entry, prefs: Preferences, rates: Rates | null) {
    const amount = total(order);
    const rate = rates?.values[prefs.currency];
    return (
        amount.toFixed(2) +
        " ₴" +
        (rate ? " · " + ((amount * 10000) / rate).toFixed(2) + " " + prefs.currency : "")
    );
}
