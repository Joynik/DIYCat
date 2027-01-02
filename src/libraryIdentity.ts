import * as React from "react";

export type Location = { uuid: string; path: string };
export const LibraryIdentity = React.createContext<Location | null>(null);
export function libraryKey(location: Location | null) {
    return location ? location.uuid + ":" + location.path : "";
}
