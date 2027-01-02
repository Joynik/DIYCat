import { readFileSync } from "node:fs";

import { defineConfig } from "vite";

export default defineConfig({
    define: {
        "import.meta.env.DIYCAT_VERSION": JSON.stringify(
            readFileSync("src-tauri/Cargo.toml", "utf8").match(/^version = "([^"]+)"/m)?.[1] +
                (process.env.DIYCAT_COMPARISON === "1" ? " · Test" : ""),
        ),
    },
    plugins: [
        {
            name: "desktop-client-directives",
            apply: "build",
            // This WebView bundle has no server component boundary.
            transform(code, id) {
                if (/node_modules\/(?:@mantine|lucide-react)\//.test(id)) {
                    const client = code.replace(/^(['"])use client\1;?/m, "");
                    if (client !== code) {
                        return { code: client, map: null };
                    }
                }
                return null;
            },
        },
    ],
    build: {
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [
                        { name: "mantine", test: /node_modules\/@mantine\// },
                        { name: "react", test: /node_modules\/(react|react-dom|scheduler)\// },
                    ],
                },
            },
        },
    },
});
