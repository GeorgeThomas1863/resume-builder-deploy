import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/client",
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("./src/client/index.html", import.meta.url)),
        auth: fileURLToPath(new URL("./src/client/auth.html", import.meta.url)),
        401: fileURLToPath(new URL("./src/client/401.html", import.meta.url)),
        404: fileURLToPath(new URL("./src/client/404.html", import.meta.url)),
        500: fileURLToPath(new URL("./src/client/500.html", import.meta.url)),
      },
    },
  },
});
