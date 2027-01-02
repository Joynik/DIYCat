import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import * as React from "react";

import { dialogTitle } from "./DialogTitle";
import type { Entry } from "./ledger";
import { inheritedSources, kinds } from "./specs";
import type { Translate } from "./ui";

export function InheritedFields({ path, t }: { path?: Entry[]; t: Translate }) {
    const [source, select] = React.useState<number | null>(null);
    const close = React.useCallback(() => select(null), []);
    const choose = React.useCallback(
        (e: React.MouseEvent<HTMLButtonElement>) => select(Number(e.currentTarget.value)),
        [],
    );
    const fields = React.useMemo(() => inheritedSources(path), [path]);
    if (!path || !fields.length) {
        return null;
    }
    const selected = path.findIndex((e) => e.id === source);
    return (
        <Stack gap="xs">
            <Text fw={600}>{t("Inherited fields", "Наследуемые поля", "Успадковані поля")}</Text>
            {path.map((owner) => {
                const names = fields.filter((f) => f.owner === owner).map((f) => f.key);
                return names.length ? (
                    <Group key={owner.id} className="linkPanel" gap="xs">
                        <Button
                            type="button"
                            size="xs"
                            variant="default"
                            value={owner.id}
                            onClick={choose}
                        >
                            {owner.name}
                        </Button>
                        <Text size="sm" flex={1}>
                            {names.join(" · ")}
                        </Text>
                    </Group>
                ) : null;
            })}
            <Modal
                size={440}
                opened={selected >= 0}
                onClose={close}
                centered
                title={dialogTitle(
                    "inherited",
                    t("Inherited fields", "Наследуемые поля", "Успадковані поля"),
                    path[selected]?.name,
                )}
            >
                <Stack>
                    {fields
                        .filter((f) => f.owner.id === source)
                        .map(({ key, rule }) => (
                            <Group className="linkPanel" justify="space-between" key={key}>
                                <Text fw={600}>
                                    {key}
                                    {rule.required ? " *" : ""}
                                </Text>
                                <Text size="sm">
                                    {[
                                        t(...kinds[rule.kind]),
                                        rule.units.join(", "),
                                        rule.initial &&
                                            t("Default", "По умолчанию", "Типово") +
                                                " · " +
                                                rule.initial,
                                        rule.min && "≥ " + rule.min,
                                        rule.max && "≤ " + rule.max,
                                        rule.options.join(", "),
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </Text>
                            </Group>
                        ))}
                    <Group justify="end">
                        <Button variant="default" onClick={close}>
                            {t("Close", "Закрыть", "Закрити")}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
