import { TextInput } from "@mantine/core";
import * as React from "react";

import { minorUnits } from "./positions";
import type { Translate } from "./ui";

function decimal(value: number | null, digits: number) {
    if (value === null) {
        return "";
    }
    const raw = String(value).padStart(digits + 1, "0");
    return raw.slice(0, -digits) + "." + raw.slice(-digits);
}

export function FixedInput({
    value,
    onChange,
    digits,
    t,
    error,
    limit = Number.MAX_SAFE_INTEGER,
    optional = false,
    zeroIsEmpty = false,
    ...props
}: {
    value: number | null;
    onChange: (n: number | null) => void;
    digits: 2 | 4;
    t: Translate;
    error?: string;
    limit?: number;
    optional?: boolean;
    zeroIsEmpty?: boolean;
    label: string;
    placeholder?: string;
    disabled?: boolean;
    flex?: number;
}) {
    const input = React.useRef<HTMLInputElement>(null);
    const [edit, setEdit] = React.useState<{ raw: string; value: number | null } | null>(null);
    const raw = edit?.value === value ? edit.raw : decimal(value, digits);
    const parse = React.useCallback(
        (s: string) => {
            if (s === "" && optional) {
                return null;
            }
            const n = minorUnits(s, digits);
            if (zeroIsEmpty && n === 0) {
                return null;
            }
            return n !== undefined && n <= limit ? n : undefined;
        },
        [optional, limit, digits, zeroIsEmpty],
    );
    const invalid = parse(raw) === undefined;
    const message = t(
        "Check the value and decimal places",
        "Проверьте число и знаки после запятой",
        "Перевірте число і знаки після коми",
    );
    React.useLayoutEffect(() => {
        input.current?.setCustomValidity(invalid ? message : "");
    }, [invalid, message]);
    const change = React.useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const text = e.currentTarget.value;
            const n = parse(text);
            setEdit({ raw: text, value: n === undefined ? value : n });
            if (n !== undefined) {
                onChange(n);
            }
        },
        [onChange, parse, value],
    );
    const finish = React.useCallback(() => {
        if (!invalid) {
            setEdit(null);
        }
    }, [invalid]);
    return (
        <TextInput
            {...props}
            ref={input}
            inputMode="decimal"
            value={raw}
            onChange={change}
            onBlur={finish}
            error={invalid ? message : error}
        />
    );
}
