import { defineConfig } from "vite";

// The sidecar as one file for Node (ADR 0028): `pnpm --filter @obsyd/sidecar build` writes dist/sidecar.mjs with
// ccxt inside, so the installed application needs no node_modules.
export default defineConfig({
  build: {
    ssr: "src/main.ts",
    outDir: "dist",
    emptyOutDir: true,
    target: "node26",
    minify: true,
    rollupOptions: {
      output: { format: "es", entryFileNames: "sidecar.mjs", codeSplitting: false },
    },
  },
  ssr: { noExternal: true, target: "node" },
  // ccxt imports the optional protobufjs for dYdX only; its "import is undefined" warnings do not concern the
  // exchanges we use, so only errors are shown.
  logLevel: "error",
});
