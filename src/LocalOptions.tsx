import { Button, Group, SegmentedControl, Select, Stack } from "@mantine/core";
import { invoke, isTauri } from "@tauri-apps/api/core";
import * as React from "react";

import { FixedInput } from "./FixedInput";
import { type Preferences } from "./storage";
import type { Translate } from "./ui";
const currencies = ["UAH", "USD", "EUR"];
export type LocalProps = {
    prefs: Preferences;
    pref: (changes: Partial<Preferences>) => void;
    t: Translate;
};
function RateField({ prefs, pref, t, code }: { code: "usd" | "eur" } & LocalProps) {
    const [busy, set] = React.useState(false);
    const [error, fail] = React.useState(false);
    const active = React.useRef(false);
    React.useLayoutEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
        };
    }, []);
    const setRate = React.useCallback(
        (rate: number, origin: string) => {
            const source = rate ? origin + " · " + new Date().toLocaleDateString("sv-SE") : "";
            pref({ [code]: rate, [code + "Source"]: source });
        },
        [code, pref],
    );
    const input = React.useCallback((v: number | null) => setRate(v ?? 0, "manual"), [setRate]);
    const fetch = React.useCallback(async () => {
        set(true);
        fail(false);
        try {
            const value = await invoke<number>("cash_rate", { currency: code.toUpperCase() });
            if (active.current) {
                setRate(value, "Minfin");
            }
        } catch {
            fail(true);
        } finally {
            set(false);
        }
    }, [code, setRate]);
    return (
        <Group align="end">
            <FixedInput
                optional
                zeroIsEmpty
                t={t}
                flex={1}
                label={code.toUpperCase() + " → UAH"}
                limit={1000000000}
                digits={4}
                placeholder={t("Automatic", "Автоматически", "Автоматично")}
                value={prefs[code] || null}
                disabled={busy}
                onChange={input}
                error={
                    error ? t("Rate unavailable", "Курс недоступен", "Курс недоступний") : undefined
                }
            />
            {isTauri() && (
                <Button variant="default" loading={busy} onClick={fetch}>
                    Minfin · {code.toUpperCase()}
                </Button>
            )}
        </Group>
    );
}
export function LocalOptions({ prefs, pref, t }: LocalProps) {
    const currency = React.useCallback(
        (value: string | null) => {
            if (value) {
                pref({ currency: value });
            }
        },
        [pref],
    );
    const [custom, setEditing] = React.useState(!!prefs.usd || !!prefs.eur);
    const choices = React.useMemo(
        () => [
            { value: "auto", label: t("NBU", "НБУ", "НБУ") },
            { value: "manual", label: t("Custom rates", "Свои курсы", "Власні курси") },
        ],
        [t],
    );
    const changeRates = React.useCallback(
        (value: string | null) => {
            if (!value) {
                return;
            }
            setEditing(value === "manual");
            if (value === "auto") {
                pref({ usd: 0, eur: 0, usdSource: "", eurSource: "" });
            }
        },
        [pref],
    );
    return (
        <>
            <div className="optionRow">
                <b>{t("Catalog currency", "Валюта каталога", "Валюта каталогу")}</b>
                <SegmentedControl data={currencies} value={prefs.currency} onChange={currency} />
            </div>
            <div className="optionRow">
                <div>
                    <b>{t("Exchange rates", "Курсы валют", "Курси валют")}</b>
                    <small>
                        {t(
                            "For new prices and comparisons",
                            "Для новых цен и сравнения",
                            "Для нових цін і порівняння",
                        )}
                    </small>
                </div>
                <Select
                    aria-label={t("Exchange rates", "Курсы валют", "Курси валют")}
                    data={choices}
                    allowDeselect={false}
                    value={custom ? "manual" : "auto"}
                    onChange={changeRates}
                />
            </div>
            {custom && (
                <Stack>
                    <small>
                        {t(
                            "Clear a rate to use the NBU quote. Overrides apply to new prices and comparisons.",
                            "Очистите поле для курса НБУ. Заданные курсы действуют для новых цен и сравнения.",
                            "Очистьте поле для курсу НБУ. Задані курси діють для нових цін і порівняння.",
                        )}
                    </small>
                    <RateField code="usd" prefs={prefs} pref={pref} t={t} />
                    <RateField code="eur" prefs={prefs} pref={pref} t={t} />
                </Stack>
            )}
        </>
    );
}
