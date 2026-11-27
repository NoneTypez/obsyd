import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./files.ts";
import { solanaKeypairs } from "./solana-keys.ts";
import { tonSecretKeys } from "./ton-keys.ts";

// check:secrets: class 1 secrets (keys, seed phrases, exchange API secrets) live only in the Rust core.
// The interface, the sidecar and the plugin SDK must neither contain key-shaped literals nor
// name things after a secret. The one command that returns a secret is reveal_secret. The API secret of an exchange
// crosses the window once, from the connect form into `connect_exchange` (E02, ADR 0060): only the files of that
// path may name it, and only it.

export type SecretRule = "key-literal" | "secret-identifier";

export interface SecretFinding {
  file: string;
  line: number;
  rule: SecretRule;
  text: string;
}

// 64 hex digits (EVM), a PEM header, or a Bitcoin WIF: base58 of 37 or 38 bytes, 51 or 52 characters that start
// with 5, K or L (mainnet) or 9, c (testnet). A Solana keypair and a TON secret key are checked by their curve
// (`solana-keys.ts`, `ton-keys.ts`). A Sui key (N07): `suiprivkey1…` in either case, or the base64 of the Ed25519
// flag 0x00 and 32 bytes (44 characters that start with A and A–P).
const KEY_LITERAL =
  /\b(?:0x)?[0-9a-fA-F]{64}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}\b|\b(?:suiprivkey|SUIPRIVKEY)1[0-9a-zA-Z]{58,}|(?<![A-Za-z0-9+/])A[A-P][A-Za-z0-9+/]{42}(?![A-Za-z0-9+/=])/g;
const SECRET_IDENTIFIER = /private_?key|seed_?phrase|mnemonic|secret_?key|api_?secret/gi;
const ALLOW = /check:secrets-allow:\s*\S/;
const API_SECRET = /^api_?secret$/i;
const API_SECRET_PATH = new Set([
  "apps/desktop/src/core/bindings.ts",
  "apps/desktop/src/core/exchanges-service.ts",
  "apps/desktop/src/modules/exchanges/connect-state.ts",
  "apps/desktop/src/modules/exchanges/ConnectParts.tsx",
  "apps/desktop/src/modules/exchanges/card/sub-state.ts",
  "apps/desktop/src/modules/exchanges/card/SubaccountFields.tsx",
]);

// The plugin template (PL06) is code that plugins start from: no key-shaped literal there either.
const SOURCE_DIRS = [
  "apps/desktop/src",
  "packages/sidecar/src",
  "packages/plugin-sdk/src",
  "templates/plugin",
];

export function scanSecrets(file: string, source: string): SecretFinding[] {
  const lines = source.split("\n");
  const findings: SecretFinding[] = [];
  lines.forEach((code, index) => {
    if (ALLOW.test(code) || ALLOW.test(lines[index - 1] ?? "")) return;
    const rules: Array<[SecretRule, RegExp]> = [
      ["key-literal", KEY_LITERAL],
      ["secret-identifier", SECRET_IDENTIFIER],
    ];
    for (const [rule, pattern] of rules) {
      for (const match of code.matchAll(pattern)) {
        if (
          rule === "secret-identifier" &&
          API_SECRET.test(match[0]) &&
          API_SECRET_PATH.has(file.replaceAll("\\", "/"))
        ) {
          continue;
        }
        findings.push({ file, line: index + 1, rule, text: match[0] });
      }
    }
    for (const text of [...solanaKeypairs(code), ...tonSecretKeys(code)]) {
      findings.push({ file, line: index + 1, rule: "key-literal", text });
    }
  });
  return findings;
}

export function checkSecrets(root: string): SecretFinding[] {
  const files = SOURCE_DIRS.flatMap((dir) => listFiles(root, dir, [".ts", ".tsx"]));
  return files.flatMap((file) => scanSecrets(file, readFileSync(join(root, file), "utf8")));
}
