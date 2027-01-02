import { Modal, type ModalProps } from "@mantine/core";
import * as React from "react";

const Parent = React.createContext<React.Dispatch<React.SetStateAction<number>> | null>(null);

// A nested preview consumes Escape without also closing the underlying card.
export function CardDialog({
    children,
    opened,
    closeOnEscape = true,
    trapFocus = true,
    ...props
}: ModalProps) {
    const parent = React.useContext(Parent);
    const [childrenOpen, setCount] = React.useState(0);
    React.useLayoutEffect(() => {
        if (!opened || !parent) {
            return undefined;
        }
        parent((n) => n + 1);
        return () => parent((n) => n - 1);
    }, [opened, parent]);
    return (
        <Modal
            {...props}
            opened={opened}
            closeOnEscape={closeOnEscape && !childrenOpen}
            trapFocus={trapFocus && !childrenOpen}
        >
            <Parent.Provider value={setCount}>{children}</Parent.Provider>
        </Modal>
    );
}
