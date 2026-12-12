import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", environment: "node", include: ["tests/server/**/*.test.ts", "tests/shared/**/*.test.ts"] } },
      { test: { name: "client", environment: "jsdom", include: ["tests/client/**/*.test.ts"] } },
    ],
  },
});
