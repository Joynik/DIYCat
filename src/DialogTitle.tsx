import {
    CircleAlert,
    Folder,
    FolderInput,
    Layers,
    PackageCheck,
    Trash2,
    Undo2,
} from "lucide-react";
import * as React from "react";
const symbols = {
    error: CircleAlert,
    project: Folder,
    inherited: Layers,
    move: FolderInput,
    receipt: PackageCheck,
    remove: Trash2,
    undo: Undo2,
};
export function dialogTitle(kind: keyof typeof symbols, label: string, subtitle?: string) {
    const Icon = symbols[kind];
    return (
        <span className="identity dialogTitle" data-danger={kind === "error" || kind === "remove"}>
            <Icon aria-hidden />
            <span>
                {label}
                {subtitle && <small>{subtitle}</small>}
            </span>
        </span>
    );
}
