import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSecrets, scanSecrets } from "./secrets.ts";

const HEX64 = "a".repeat(64);
const scan = (source: string) => scanSecrets("a.ts", source);

describe("scanSecrets", () => {
  it("flags a 64-digit hex literal, with or without 0x", () => {
    expect(scan(`const k = "${HEX64}";`)).toMatchObject([{ rule: "key-literal", line: 1 }]);
    expect(scan(`const k = "0x${HEX64}";`)).toMatchObject([{ rule: "key-literal" }]);
  });

  it("flags a Bitcoin WIF line, compressed or not, of either network (N03)", () => {
    for (const wif of [
      `K${"w".repeat(51)}`,
      `L${"w".repeat(51)}`,
      `5${"H".repeat(50)}`,
      `c${"M".repeat(51)}`,
    ])
      expect(scan(`const k = "${wif}";`)).toMatchObject([{ rule: "key-literal" }]);
  });

  it("does not flag a bech32 address or a shorter base58 word", () => {
    expect(scan(`const a = "bc1q${"w".repeat(38)}";`)).toEqual([]);
    expect(scan(`const s = "K${"w".repeat(43)}";`)).toEqual([]);
  });

  it("does not flag a 40-digit address", () => {
    expect(scan(`const a = "0x${"b".repeat(40)}";`)).toEqual([]);
  });

  it("flags a PEM private key header", () => {
    expect(scan("const p = '-----BEGIN EC PRIVATE KEY-----';")).toMatchObject([
      { rule: "key-literal" },
    ]);
  });

  it.each([
    "privateKey",
    "private_key",
    "seedPhrase",
    "seed_phrase",
    "mnemonic",
    "secretKey",
    "apiSecret",
    "api_secret",
    "hasPrivateKey",
  ])("flags the identifier %s", (name) => {
    expect(scan(`export type T = { ${name}: string };`)).toMatchObject([
      { rule: "secret-identifier" },
    ]);
  });

  it("allows reveal_secret, the one command that returns a secret", () => {
    expect(scan("await invoke('reveal_secret', { id });")).toEqual([]);
    expect(scan("export function revealSecret() {}")).toEqual([]);
  });

  it("accepts a line marked with check:secrets-allow and a reason", () => {
    expect(scan("const x = { privateKey: 1 }; // check:secrets-allow: fixture name")).toEqual([]);
    expect(scan("// check:secrets-allow: negative test\nconst x = { privateKey: 1 };")).toEqual([]);
  });

  it("does not accept check:secrets-allow without a reason", () => {
    expect(scan("const x = { privateKey: 1 }; // check:secrets-allow:")).toHaveLength(1);
  });
});

describe("checkSecrets", () => {
  it("scans the interface and the packages, tests included", () => {
    const root = mkdtempSync(join(tmpdir(), "obsyd-secrets-"));
    const bad = {
      "apps/desktop/src/a.ts": "const mnemonic = 1;\n",
      "packages/sidecar/src/b.ts": "const apiSecret = 1;\n",
    };
    for (const [path, body] of Object.entries(bad)) {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), body);
    }
    expect(checkSecrets(root).map((f) => f.file)).toEqual([
      "apps/desktop/src/a.ts",
      "packages/sidecar/src/b.ts",
    ]);
  });
});
