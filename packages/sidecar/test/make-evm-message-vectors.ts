// Test vectors for the EIP-191 message signing of the core (PL07), taken from UNMODIFIED viem: for each case `key` is
// a fictional private key, `text` the message (UTF-8), `hash` what `hashMessage` gives (Keccak of
// "\x19Ethereum Signed Message:\n" + byte length + text), `signature` what `signMessage` gives (r ‖ s ‖ v, v 27/28)
// and `address` the signer. RFC 6979 makes the signature deterministic, so the core must produce exactly it.
// Run: `node packages/sidecar/test/make-evm-message-vectors.ts` (writes the JSON next to the Rust code).
// All keys are fictional repeated bytes; the domain and the addresses are made up.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Hex, hashMessage } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const key = (byte: string): Hex => `0x${byte.repeat(32)}`;

const SIGN_IN = [
  "app.example.org wants you to sign in with your Ethereum account:",
  "0x1111111111111111111111111111111111111111",
  "",
  "Sign in to the fictional example.",
  "",
  "URI: https://app.example.org",
  "Version: 1",
  "Chain ID: 1",
  "Nonce: 32891756",
  "Issued At: 2026-11-27T10:00:00.000Z",
].join("\n");

/** Exactly 2048 bytes of UTF-8: the longest message the core signs. */
const LONGEST = `${"Привет ".repeat(150)}${"a".repeat(98)}`;

const CASES = [
  { name: "ascii", key: key("11"), text: "hello" },
  { name: "unicode", key: key("2b"), text: "Вход в OBSYD ✓ 🙂" },
  { name: "sign-in-multiline", key: key("3c"), text: SIGN_IN },
  { name: "longest", key: key("4d"), text: LONGEST },
];

async function vector(item: (typeof CASES)[number]) {
  const account = privateKeyToAccount(item.key);
  return {
    name: item.name,
    key: item.key,
    text: item.text,
    bytes: Buffer.byteLength(item.text, "utf8"),
    hash: hashMessage(item.text),
    signature: await account.signMessage({ message: item.text }),
    address: account.address,
  };
}

export async function makeMessageVectors() {
  return {
    about:
      "EIP-191 personal_sign messages signed by unmodified viem with fictional keys (repeated bytes).",
    vectors: await Promise.all(CASES.map(vector)),
  };
}

const target = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../apps/desktop/src-tauri/src/signer/evm/message_vectors.json",
);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(target, `${JSON.stringify(await makeMessageVectors(), null, 2)}\n`);
  console.log(`wrote ${target}`);
}
