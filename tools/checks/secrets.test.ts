import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSecrets, scanSecrets } from "./secrets.ts";

const HEX64 = "a".repeat(64);
/** The RFC 8032 test keys of the core's Solana vectors (nobody's wallets). */
const SOLANA = JSON.parse(
  readFileSync(
    new URL("../../apps/desktop/src-tauri/src/signer/solana/vectors.json", import.meta.url),
    "utf8",
  ),
) as { rfc8032: unknown[] };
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

  it("flags a Solana keypair in base58 or as a solana-keygen array, not a signature of the same length (N04)", () => {
    const vector = SOLANA.rfc8032[0] as { secret: string; public: string; keypair: string };
    const bytes = [...Buffer.from(vector.secret + vector.public, "hex")];
    expect(scan(`const k = "${vector.keypair}";`)).toMatchObject([{ rule: "key-literal" }]);
    expect(scan(`const k = [${bytes.join(", ")}];`)).toMatchObject([{ rule: "key-literal" }]);
    const signature = `${vector.keypair.slice(0, -1)}${vector.keypair.endsWith("2") ? "3" : "2"}`;
    expect(scan(`const s = "${signature}";`)).toEqual([]);
    const mixed = [...bytes.slice(0, 32), ...Array(32).fill(7)];
    expect(scan(`const a = [${mixed.join(",")}];`)).toEqual([]);
  });

  it("flags a TON secret key of 128 hex digits in either case, not a 64-byte hash (N05)", () => {
    const vector = SOLANA.rfc8032[1] as { secret: string; public: string };
    const line = `${vector.secret}${vector.public}`;
    expect(scan(`const k = "${line}";`)).toMatchObject([{ rule: "key-literal" }]);
    expect(scan(`const k = "${line.toUpperCase()}";`)).toMatchObject([{ rule: "key-literal" }]);
    const hash = `${vector.secret}${"c".repeat(64)}`;
    expect(scan(`const h = "${hash}";`)).toEqual([]);
  });

  it("flags a cosmos: key line of 64 hex digits, with or without 0x (N06)", () => {
    const digits = "7".repeat(64);
    expect(scan(`const k = "cosmos:${digits}";`)).toMatchObject([{ rule: "key-literal" }]);
    expect(scan(`const k = "cosmos:0x${digits.toUpperCase()}";`)).toMatchObject([
      { rule: "key-literal" },
    ]);
    expect(scan(`const a = "cosmos1${"q".repeat(38)}";`)).toEqual([]);
  });

  it("flags a suiprivkey line in either case and base64 of an Ed25519 flag and 32 bytes, not a Sui address (N07)", () => {
    const data = "q".repeat(59);
    expect(scan(`const k = "suiprivkey1${data}";`)).toMatchObject([{ rule: "key-literal" }]);
    expect(scan(`const k = "SUIPRIVKEY1${data.toUpperCase()}";`)).toMatchObject([
      { rule: "key-literal" },
    ]);
    const flagged = Buffer.concat([Buffer.from([0]), Buffer.alloc(32, 9)]).toString("base64");
    expect(scan(`const k = "${flagged}";`)).toMatchObject([{ rule: "key-literal" }]);
    expect(scan(`const a = "0x${"ab".repeat(16)}";`)).toEqual([]);
    expect(scan(`const s = "${Buffer.alloc(33, 1).toString("base64")}";`)).toEqual([]);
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

  it("allows the API secret of an exchange only on its way into the core (E02, E03)", () => {
    const line = "const request = { apiSecret: form.apiSecret };";
    for (const file of [
      "apps/desktop/src/core/bindings.ts",
      "apps/desktop/src/core/exchanges-service.ts",
      "apps/desktop/src/modules/exchanges/connect-state.ts",
      "apps/desktop/src/modules/exchanges/ConnectParts.tsx",
      "apps/desktop/src/modules/exchanges/card/sub-state.ts",
      "apps/desktop/src/modules/exchanges/card/SubaccountFields.tsx",
    ]) {
      expect(scanSecrets(file, line)).toEqual([]);
    }
    for (const file of [
      "apps/desktop/src/modules/wallets/WalletsPage.tsx",
      "packages/sidecar/src/exchange/readers.ts",
      "apps/desktop/src/modules/exchanges/ExchangesTable.tsx",
      "apps/desktop/src/modules/exchanges/card/ExchangePage.tsx",
    ]) {
      expect(scanSecrets(file, line)).toHaveLength(2);
    }
    expect(
      scanSecrets("apps/desktop/src/core/exchanges-service.ts", "const secretKey = 1;"),
    ).toHaveLength(1);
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
