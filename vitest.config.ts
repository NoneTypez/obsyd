import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "tools",
          environment: "node",
          include: ["tools/**/*.test.ts"],
          globalSetup: ["tools/stub-build.global-setup.ts"],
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
