import {
    Avatar,
    Button,
    FileButton,
    Group,
    NumberInput,
    Select,
    SimpleGrid,
    Stack,
    TextInput,
} from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";

import { desktop, type Preferences } from "./storage";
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
    const input = React.useCallback(
        (v: string | number) => pref({ [code]: Math.round(Number(v) * 10000) }),
        [code, pref],
    );
    const fetch = React.useCallback(async () => {
        set(true);
        fail(false);
        try {
            const value = await invoke<number>("cash_rate", { currency: code.toUpperCase() });
            pref({ [code]: value });
        } catch {
            fail(true);
        } finally {
            set(false);
        }
    }, [code, pref]);
    return (
        <Group align="end">
            <NumberInput
                flex={1}
                label={code.toUpperCase() + " → UAH"}
                min={0}
                max={100000}
                decimalScale={4}
                placeholder={t("Automatic", "Автоматически", "Автоматично")}
                value={prefs[code] ? prefs[code] / 10000 : ""}
                disabled={busy}
                onChange={input}
                error={
                    error ? t("Rate unavailable", "Курс недоступен", "Курс недоступний") : undefined
                }
            />
            {desktop && (
                <Button variant="default" loading={busy} onClick={fetch}>
                    Minfin · {code.toUpperCase()}
                </Button>
            )}
        </Group>
    );
}
export function LocalOptions({ prefs, pref, t }: LocalProps) {
    const name = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => pref({ [e.target.name]: e.target.value }),
        [pref],
    );
    const currency = React.useCallback(
        (value: string | null) => {
            if (value) {
                pref({ currency: value });
            }
        },
        [pref],
    );
    const [error, fail] = React.useState(false);
    const clear = React.useCallback(() => pref({ avatar: "" }), [pref]);
    const upload = React.useCallback(
        async (file: File | null) => {
            if (!file) {
                return;
            }
            fail(false);
            const url = URL.createObjectURL(file);
            try {
                if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                    throw Error();
                }
                const image = new Image();
                image.src = url;
                await image.decode();
                const canvas = document.createElement("canvas");
                canvas.width = 160;
                canvas.height = 160;
                const context = canvas.getContext("2d");
                if (!context) {
                    throw Error();
                }
                const size = Math.min(image.width, image.height);
                context.drawImage(
                    image,
                    (image.width - size) / 2,
                    (image.height - size) / 2,
                    size,
                    size,
                    0,
                    0,
                    160,
                    160,
                );
                pref({ avatar: canvas.toDataURL("image/png") });
            } catch {
                fail(true);
            } finally {
                URL.revokeObjectURL(url);
            }
        },
        [pref],
    );
    return (
        <>
            <section>
                <h2>{t("Local profile", "Локальный профиль", "Локальний профіль")}</h2>
                <Stack>
                    <Group>
                        <Avatar src={prefs.avatar || null} alt={prefs.first} />
                        <FileButton onChange={upload} accept="image/png,image/jpeg,image/webp">
                            {(props) => (
                                <Button variant="default" {...props}>
                                    {t("Choose avatar", "Выбрать аватар", "Вибрати аватар")}
                                </Button>
                            )}
                        </FileButton>
                        {prefs.avatar && (
                            <Button variant="default" onClick={clear}>
                                {t("Remove avatar", "Убрать аватар", "Прибрати аватар")}
                            </Button>
                        )}
                        {error && (
                            <small>
                                {t(
                                    "Cannot read image",
                                    "Не удалось открыть фото",
                                    "Не вдалося відкрити фото",
                                )}
                            </small>
                        )}
                    </Group>
                    <SimpleGrid cols={2}>
                        <TextInput
                            label={t("First name", "Имя", "Ім’я")}
                            name="first"
                            maxLength={150}
                            value={prefs.first}
                            onChange={name}
                        />
                        <TextInput
                            label={t("Last name", "Фамилия", "Прізвище")}
                            name="last"
                            maxLength={150}
                            value={prefs.last}
                            onChange={name}
                        />
                    </SimpleGrid>
                    <TextInput
                        label={t("Email", "Электронная почта", "Електронна пошта")}
                        type="email"
                        name="email"
                        maxLength={120}
                        value={prefs.email}
                        onChange={name}
                    />
                </Stack>
            </section>
            <section>
                <h2>{t("Exchange rates", "Курсы валют", "Курси валют")}</h2>
                <Stack>
                    <Select
                        label={t("Catalog currency", "Валюта каталога", "Валюта каталогу")}
                        data={currencies}
                        value={prefs.currency}
                        allowDeselect={false}
                        onChange={currency}
                    />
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
            </section>
        </>
    );
}
