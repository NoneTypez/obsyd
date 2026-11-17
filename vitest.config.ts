import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "tools",
          environment: "node",
          include: ["tools/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "sidecar",
          environment: "node",
          include: ["packages/sidecar/**/*.test.ts"],
        },
      },
      "apps/desktop",
    ],
  },
});
