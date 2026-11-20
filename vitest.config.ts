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
          // Closing Chrome in an `afterAll` takes longer than the default 10 s on a loaded machine (W04).
          hookTimeout: 60_000,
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
