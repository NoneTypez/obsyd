// Dependency rules from the architecture notes ("Правила зависимостей"). Paths are relative to the repo root.
// dependency-cruiser 18 does not support TypeScript 7, so TypeScript is parsed with @swc/core.
const UI = "^apps/desktop/src";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "modules-do-not-import-modules",
      comment: "A module never imports another module; shared things go to core or ui.",
      severity: "error",
      from: { path: `${UI}/modules/([^/]+)/` },
      to: { path: `${UI}/modules/`, pathNot: `${UI}/modules/$1/` },
    },
    {
      name: "modules-import-only-core-and-ui",
      comment: "A module imports only npm packages, core, ui and its own files.",
      severity: "error",
      from: { path: `${UI}/modules/` },
      to: { path: "^(apps|packages)/", pathNot: `${UI}/(modules/[^/]+|core|ui)/` },
    },
    {
      name: "core-does-not-import-upper-layers",
      severity: "error",
      from: { path: `${UI}/core/` },
      to: { path: `${UI}/(ui|modules|app)/` },
    },
    {
      name: "ui-does-not-import-upper-layers",
      severity: "error",
      from: { path: `${UI}/ui/` },
      to: { path: `${UI}/(modules|app)/` },
    },
    {
      name: "tauri-only-through-the-bridge",
      comment:
        "Only core/bridge and the generated core/bindings.ts talk to Tauri; everything else uses the contracts of core.",
      severity: "error",
      from: { path: `${UI}/`, pathNot: `${UI}/core/(bridge/|bindings\\.ts$)` },
      to: { path: "@tauri-apps/" },
    },
    {
      name: "interface-does-not-import-sidecar",
      severity: "error",
      from: { path: "^apps/" },
      to: { path: "^packages/sidecar/" },
    },
    {
      name: "sidecar-does-not-import-interface",
      severity: "error",
      from: { path: "^packages/sidecar/" },
      to: { path: "^apps/" },
    },
    {
      name: "plugin-sdk-imports-only-types",
      comment: "The plugin SDK package imports nothing but types.",
      severity: "error",
      from: { path: "^packages/plugin-sdk/" },
      to: { pathNot: "^packages/plugin-sdk/", dependencyTypesNot: ["type-only"] },
    },
  ],
  options: {
    parser: "swc",
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(dist|coverage|target)/" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".json"],
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
    },
  },
};
