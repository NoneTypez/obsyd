import { isKeypair } from "./solana-keys.ts";

// A TON secret key literal for check:secrets (N05): 128 hex digits (the @ton/crypto secret key), whose second half
// is the Ed25519 public key of the first. A SHA-512 hash or any other 64 bytes in hex never matches, so only a real
// key is flagged.

const HEX128 = /\b[0-9a-fA-F]{128}\b/g;

/** Every TON secret key written in the line. */
export function tonSecretKeys(code: string): string[] {
  return [...code.matchAll(HEX128)]
    .map((m) => m[0])
    .filter((text) => isKeypair(Buffer.from(text, "hex")));
}
