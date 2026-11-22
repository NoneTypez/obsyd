// The Cosmos vectors of the core (N06, ADR 0057) against an independent computation with Node's own secp256k1,
// SHA-256 and RIPEMD-160 and a bech32 encoder written from BIP-173 (`bech32.ts`): every key of the public test mnemonic gives
// the compressed public key and the account address the core's vectors say. The vectors were written by unmodified
// @cosmjs; the core computes them with k256, sha2, ripemd and the bech32 crate. This is a third, separate path.
import { createECDH, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bech32 } from "./bech32.ts";

interface Vector {
  path: string;
  key: string;
  pubkey: string;
  address: string;
}

const VECTORS: { accounts: Vector[] } = JSON.parse(
  readFileSync(
    new URL("../../apps/desktop/src-tauri/src/signer/cosmos/vectors.json", import.meta.url),
    "utf8",
  ),
);
function publicOf(key: string): Buffer {
  const ecdh = createECDH("secp256k1");
  ecdh.setPrivateKey(Buffer.from(key, "hex"));
  return ecdh.getPublicKey(null, "compressed");
}

const hash160 = (bytes: Buffer) =>
  createHash("ripemd160").update(createHash("sha256").update(bytes).digest()).digest();

describe("Cosmos vectors", () => {
  it("has three keys of the test mnemonic", () => {
    expect(VECTORS.accounts.map((v) => v.path)).toEqual([
      "m/44'/118'/0'/0/0",
      "m/44'/118'/0'/0/1",
      "m/44'/118'/0'/0/2",
    ]);
  });

  it.each(VECTORS.accounts)("$address is the account of its key", (vector) => {
    const publicKey = publicOf(vector.key);
    expect(publicKey.toString("hex")).toBe(vector.pubkey);
    expect(bech32("cosmos", hash160(publicKey))).toBe(vector.address);
  });

  it("writes the BIP-173 example of an empty program", () => {
    expect(bech32("a", Buffer.alloc(0))).toBe("a12uel5l");
  });
});
