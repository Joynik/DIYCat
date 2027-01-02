import { MantineProvider } from "@mantine/core";
import { invoke } from "@tauri-apps/api/core";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { errorMessage } from "./errors";
import { desktop, type Library, loadPreferences, openLibrary, type Preferences } from "./storage";
import { theme, type Translate } from "./ui";
import { LibraryWindow } from "./window/LibraryWindow";

function App({
    initial,
    library,
    problem,
}: {
    initial: Preferences;
    library: Library | null;
    problem: string;
}) {
    const [prefs, setPrefs] = React.useState(initial);
    const appearance = React.useMemo(
        () => theme(prefs.accent, prefs.lang),
        [prefs.accent, prefs.lang],
    );
    return (
        <MantineProvider theme={appearance} forceColorScheme={prefs.dark ? "dark" : "light"}>
            <LibraryWindow prefs={prefs} setPrefs={setPrefs} library={library} problem={problem} />
        </MantineProvider>
    );
}

let windowShown = false;

function InitialView({ children }: { children: React.ReactNode }) {
    React.useLayoutEffect(() => {
        if (!desktop || windowShown) {
            return undefined;
        }
        let frame = 0;
        const cancel = () => {
            clearTimeout(timeout);
            cancelAnimationFrame(frame);
        };
        const reveal = () => {
            cancel();
            // Hidden WebKit windows may suspend animation frames. Flush layout on that path.
            document.documentElement.getBoundingClientRect();
            void invoke("show_ready_window").then(() => {
                windowShown = true;
                return true;
            });
        };
        const timeout = window.setTimeout(reveal, 250);
        frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(reveal);
        });
        return cancel;
    }, []);
    return children;
}

const root = createRoot(document.getElementById("root")!);
async function start() {
    const [initial, result] = await Promise.all([
        loadPreferences(),
        desktop
            ? openLibrary().then(
                  (library) => ({ library, problem: library?.warning ?? "" }),
                  (error: unknown) => ({ library: null, problem: String(error) }),
              )
            : { library: null, problem: "" },
    ]);
    root.render(
        <InitialView>
            <App initial={initial} {...result} />
        </InitialView>,
    );
}
void start().catch((reason: unknown) => {
    const lang = navigator.language.split("-")[0];
    const t: Translate = (en, ru, uk) => (lang === "ru" ? ru : lang === "uk" ? uk : en);
    root.render(
        <InitialView>
            <main role="alert">
                <h1>DIYCat</h1>
                <p>{errorMessage(typeof reason === "string" ? reason : "settings", t)}</p>
            </main>
        </InitialView>,
    );
});
