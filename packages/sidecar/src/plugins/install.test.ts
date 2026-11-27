// The install of a plugin (PL02, ADR 0082): the package check of PL06, the expected hash compared whole, exactly
// the checked bytes written into `<root>/<id>/<hash>/` read-only, through a hidden folder renamed at the end.
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { installedHash, installPackage, removeVersion } from "./install.ts";
import { inspectPackage } from "./package/inspect.ts";

const TEMPLATE = fileURLToPath(new URL("../../../../templates/plugin/", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../test/fixtures/plugins/example/", import.meta.url));
const HOSTILE = fileURLToPath(new URL("../../test/fixtures/plugins/hostile/", import.meta.url));

function scratch(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), "obsyd-install-")));
}

function copy(from: string): string {
  const dir = join(scratch(), "source");
  cpSync(from, dir, { recursive: true });
  return dir;
}

describe("installPackage", () => {
  it("installs a clean copy of the template as it is, read-only, at its id and hash", async () => {
    const root = scratch();
    const report = await inspectPackage(TEMPLATE);
    const result = await installPackage({ source: TEMPLATE, root });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hash).toBe(report.hash);
    const dir = join(root, result.manifest.id, result.hash);
    const files = report.files.map((file) => file.path);
    expect(result.files).toBe(files.length);
    for (const path of files) {
      expect(readFileSync(join(dir, path))).toEqual(
        Buffer.from(report.files.find((f) => f.path === path)?.bytes ?? []),
      );
      if (process.platform !== "win32") expect(statSync(join(dir, path)).mode & 0o222).toBe(0);
    }
    expect(existsSync(join(dir, ".sdk"))).toBe(false);
    expect(readdirSync(join(root, result.manifest.id))).toEqual([result.hash]);
    expect(await installedHash(dir)).toBe(result.hash);
  });

  it("refuses a hash that is not the expected one, whole, and writes nothing", async () => {
    const root = scratch();
    const { hash } = await inspectPackage(EXAMPLE);
    const wrong = `${hash?.slice(0, 63)}${hash?.endsWith("0") ? "1" : "0"}`;
    for (const expected of [wrong, hash?.slice(0, 12) ?? ""]) {
      const result = await installPackage({ source: EXAMPLE, root, expectedHash: expected });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.problems.map((problem) => problem.code)).toEqual(["hashMismatch"]);
    }
    expect(readdirSync(root)).toEqual([]);
  });

  it("takes the expected hash in either case", async () => {
    const { hash } = await inspectPackage(EXAMPLE);
    const result = await installPackage({
      source: EXAMPLE,
      root: scratch(),
      expectedHash: hash?.toUpperCase() ?? "",
    });
    expect(result.ok).toBe(true);
  });

  it("refuses a package with problems and writes nothing", async () => {
    const root = scratch();
    const result = await installPackage({ source: HOSTILE, root });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.some((problem) => problem.code === "forbiddenImport")).toBe(true);
    expect(readdirSync(root)).toEqual([]);
  });

  it("installs the same code twice into the one folder, and a changed copy beside it", async () => {
    const root = scratch();
    const source = copy(EXAMPLE);
    const first = await installPackage({ source, root });
    const again = await installPackage({ source, root });
    const manifest = JSON.parse(readFileSync(join(source, "manifest.json"), "utf8"));
    writeFileSync(join(source, "manifest.json"), JSON.stringify({ ...manifest, version: "1.1.0" }));
    const changed = await installPackage({ source, root });
    if (!(first.ok && again.ok && changed.ok)) throw new Error("installs");
    expect(again.hash).toBe(first.hash);
    expect(changed.hash).not.toBe(first.hash);
    expect(readdirSync(join(root, "example-drop")).sort()).toEqual(
      [first.hash, changed.hash].sort(),
    );
  });

  it("puts back a version folder whose files were changed on the disk", async () => {
    const root = scratch();
    const first = await installPackage({ source: EXAMPLE, root });
    if (!first.ok) throw new Error("installs");
    const manifest = join(root, "example-drop", first.hash, "manifest.json");
    chmodSync(manifest, 0o644);
    writeFileSync(manifest, "{}");
    expect(await installedHash(join(root, "example-drop", first.hash))).not.toBe(first.hash);
    await installPackage({ source: EXAMPLE, root });
    expect(await installedHash(join(root, "example-drop", first.hash))).toBe(first.hash);
  });

  it("refuses a root or a source that is not absolute", async () => {
    await expect(installPackage({ source: EXAMPLE, root: "plugins" })).rejects.toThrow();
    await expect(installPackage({ source: "example", root: scratch() })).rejects.toThrow();
  });
});

describe("removeVersion", () => {
  it("removes a version folder and the plugin folder once it is empty", async () => {
    const root = scratch();
    const result = await installPackage({ source: EXAMPLE, root });
    if (!result.ok) throw new Error("installs");
    expect(await removeVersion({ root, key: "example-drop", hash: result.hash })).toBe(true);
    expect(readdirSync(root)).toEqual([]);
    expect(await removeVersion({ root, key: "example-drop", hash: result.hash })).toBe(false);
  });

  it.each([
    ["..", "a".repeat(64)],
    ["example-drop", "../x"],
    ["Example", "a".repeat(64)],
    ["example-drop", "A".repeat(64)],
  ])("refuses a key or hash outside their forms: %s %s", async (key, hash) => {
    await expect(removeVersion({ root: scratch(), key, hash })).rejects.toThrow();
  });
});
