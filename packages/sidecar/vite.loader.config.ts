import { defineConfig } from "vite";

// The loader of plugin processes (PL02, ADR 0082) as one file of its own: the sandbox lets a plugin process read the
// loader's folder, so `dist/plugin-loader/` holds `boot.mjs` and nothing else. Built after `vite.config.ts`.
export default defineConfig({
  build: {
    ssr: "src/plugins/loader/boot.ts",
    outDir: "dist/plugin-loader",
    emptyOutDir: true,
    target: "node26",
    minify: true,
    rollupOptions: {
      output: { format: "es", entryFileNames: "boot.mjs", codeSplitting: false },
    },
  },
  ssr: { noExternal: true, target: "node" },
  logLevel: "error",
});
