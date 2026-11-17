import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkNodeVersion,
  nodeBinaryPath,
  parseHostTriple,
  SIDECAR_CONFIG,
  tauriArgs,
} from "./plan.ts";

describe("sidecar packaging (ADR 0028)", () => {
  it("names the Node binary after the target triple, with .exe on Windows", () => {
    const dir = join("apps", "desktop", "src-tauri", "binaries");
    expect(nodeBinaryPath("root", "aarch64-apple-darwin")).toBe(
      join("root", dir, "obsyd-node-aarch64-apple-darwin"),
    );
    expect(nodeBinaryPath("root", "x86_64-pc-windows-msvc")).toBe(
      join("root", dir, "obsyd-node-x86_64-pc-windows-msvc.exe"),
    );
  });

  it("reads the host triple from rustc -vV", () => {
    const output = "rustc 1.98.0\nbinary: rustc\nhost: x86_64-pc-windows-msvc\nrelease: 1.98.0\n";
    expect(parseHostTriple(output)).toBe("x86_64-pc-windows-msvc");
    expect(parseHostTriple("host: aarch64-apple-darwin\r\n")).toBe("aarch64-apple-darwin");
    expect(() => parseHostTriple("rustc 1.98.0\n")).toThrow("host");
  });

  it("packs only the Node of .nvmrc", () => {
    expect(() => checkNodeVersion("v26.13.1", "26.13.1\n")).not.toThrow();
    expect(() => checkNodeVersion("v24.13.0", "26.13.1\n")).toThrow("26.13.1");
  });

  it("adds the sidecar config to tauri dev and tauri build only", () => {
    expect(tauriArgs(["dev"])).toEqual(["dev", "--config", SIDECAR_CONFIG]);
    expect(tauriArgs(["build", "--bundles", "dmg"])).toEqual([
      "build",
      "--config",
      SIDECAR_CONFIG,
      "--bundles",
      "dmg",
    ]);
    expect(tauriArgs(["info"])).toEqual(["info"]);
    expect(tauriArgs([])).toEqual([]);
    expect(SIDECAR_CONFIG).toBe(join("src-tauri", "tauri.sidecar.conf.json"));
  });
});
