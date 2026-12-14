import { defineConfig } from "vite";

export default defineConfig({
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
