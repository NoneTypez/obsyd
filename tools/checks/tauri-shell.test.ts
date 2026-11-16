import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const tauriDir = join(root, "apps", "desktop", "src-tauri");

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

interface WindowConfig {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
}

interface TauriConfig {
  identifier: string;
  app: {
    withGlobalTauri?: boolean;
    windows: WindowConfig[];
    security: { csp: string | Record<string, string> | null };
  };
  build: { devUrl: string };
}

describe("tauri.conf.json", () => {
  const configPath = join(tauriDir, "tauri.conf.json");

  it("opens a 1440x900 window that cannot shrink below 1200x800", () => {
    const [window] = readJson<TauriConfig>(configPath).app.windows;
    expect(window).toMatchObject({ width: 1440, height: 900, minWidth: 1200, minHeight: 800 });
  });

  it("sets a content security policy and does not expose the global Tauri object", () => {
    const { app } = readJson<TauriConfig>(configPath);
    expect(app.security.csp).toBeTruthy();
    expect(app.withGlobalTauri ?? false).toBe(false);
  });

  it("points the dev window at the Vite port that the dev server pins", () => {
    expect(readJson<TauriConfig>(configPath).build.devUrl).toBe("http://localhost:5173");
  });
});

describe("capabilities", () => {
  it("grant only the core defaults: no shell, file system or network plugin", () => {
    const capability = readJson<{ permissions: string[] }>(
      join(tauriDir, "capabilities", "default.json"),
    );
    expect(capability.permissions).toEqual(["core:default"]);
  });
});

// Every crate of the core is pinned to an exact version ("=1.2.3"), like the npm packages.
const EXACT_CRATE = /^=\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

function crateRequirements(manifest: string): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  let inDependencies = false;
  for (const line of manifest.split("\n")) {
    const section = /^\[(.+)\]\s*$/.exec(line.trim());
    if (section) {
      inDependencies = /(^|\.)(dev-|build-)?dependencies$/.test(section[1] ?? "");
      continue;
    }
    if (!inDependencies) continue;
    const entry = /^([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)")/.exec(
      line.trim(),
    );
    if (entry) found.push([entry[1] ?? "", entry[2] ?? entry[3] ?? ""]);
  }
  return found;
}

describe("Cargo.toml", () => {
  const manifests = [join(root, "Cargo.toml"), join(tauriDir, "Cargo.toml")];

  it("exists as a workspace root and as the core crate", () => {
    expect(manifests.every((path) => existsSync(path))).toBe(true);
    expect(readFileSync(manifests[0] ?? "", "utf8")).toContain("[workspace]");
  });

  it("pins every dependency to an exact version", () => {
    const loose: string[] = [];
    for (const path of manifests) {
      for (const [name, requirement] of crateRequirements(readFileSync(path, "utf8"))) {
        if (!EXACT_CRATE.test(requirement)) loose.push(`${path}: ${name} ${requirement}`);
      }
    }
    expect(loose).toEqual([]);
  });

  it("understands the manifest format: a loose requirement is reported", () => {
    const sample = '[dependencies]\ntauri = "2"\nserde = { version = "=1.0.229", features = [] }\n';
    expect(crateRequirements(sample)).toEqual([
      ["tauri", "2"],
      ["serde", "=1.0.229"],
    ]);
  });
});
