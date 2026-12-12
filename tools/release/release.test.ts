import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTITLEMENTS, entitlementKeys, ROOT, readVersions, signatureOf } from "./release.ts";

// Z04 (ADR 0112), U01 (ADR 0113): the version of the release (0.1.1, the first that updates itself) in every manifest, and the ad-hoc signature of the macOS bundle.
describe("release versions", () => {
  it("names one version in Cargo, Tauri and both package.json files", () => {
    const versions = readVersions(ROOT);
    expect(versions).toEqual({
      cargo: "0.1.1",
      tauri: "0.1.1",
      root: "0.1.1",
      desktop: "0.1.1",
    });
  });
});

describe("macOS signing config", () => {
  const conf = JSON.parse(
    readFileSync(join(ROOT, "apps", "desktop", "src-tauri", "tauri.conf.json"), "utf8"),
  );

  it("signs ad hoc with the hardened runtime and our entitlements", () => {
    expect(conf.bundle.macOS).toMatchObject({
      signingIdentity: "-",
      hardenedRuntime: true,
      entitlements: "Entitlements.plist",
    });
  });

  it("grants Node only the JIT it needs", () => {
    const plist = readFileSync(
      join(ROOT, "apps", "desktop", "src-tauri", "Entitlements.plist"),
      "utf8",
    );
    expect(entitlementKeys(plist)).toEqual([...ENTITLEMENTS]);
  });
});

describe("codesign output", () => {
  it("reads an ad-hoc signature with the hardened runtime", () => {
    const text = [
      "Executable=/x/OBSYD.app/Contents/MacOS/obsyd-node",
      "Identifier=obsyd-node",
      "CodeDirectory v=20500 size=1142576 flags=0x10002(adhoc,runtime) hashes=35695+7 location=embedded",
      "Signature=adhoc",
      "TeamIdentifier=not set",
    ].join("\n");
    expect(signatureOf(text)).toEqual({ adhoc: true, runtime: true, linkerOnly: false });
  });

  it("tells a linker signature, which seals no bundle", () => {
    const text =
      "CodeDirectory v=20400 size=240696 flags=0x20002(adhoc,linker-signed) hashes=7518+0\nSignature=adhoc";
    expect(signatureOf(text)).toEqual({ adhoc: true, runtime: false, linkerOnly: true });
  });

  it("reads the keys of an entitlements plist set to true", () => {
    const plist = `<?xml version="1.0"?><plist version="1.0"><dict>
      <key>com.apple.security.cs.allow-jit</key><true/>
      <key>com.apple.security.cs.debugger</key><false/>
    </dict></plist>`;
    expect(entitlementKeys(plist)).toEqual(["com.apple.security.cs.allow-jit"]);
  });
});
