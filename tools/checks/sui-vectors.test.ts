// The Sui vectors of the core (N07, ADR 0058) against an independent computation: Node's own Ed25519, a BLAKE2b
// written here from RFC 7693 (`blake2b.ts`, checked against Node's blake2b512 and the RFC example) and a bech32
// encoder written from BIP-173 (`bech32.ts`). The vectors were written by unmodified @mysten/sui; the core computes
// them with ed25519-dalek, blake2 and its own bech32 in the vault. This is a third, separate path.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bech32 } from "./bech32.ts";
import { blake2b } from "./blake2b.ts";

interface Vector {
  secret: string;
  public: string;
  address: string;
  suiprivkey: string;
  base64: string;
}

const VECTORS: { rfc8032: Vector[] } = JSON.parse(
  readFileSync(
    new URL("../../apps/desktop/src-tauri/src/signer/sui/vectors.json", import.meta.url),
    "utf8",
  ),
);
/** PKCS #8 of an Ed25519 secret: this header and the 32 bytes. */
const PKCS8_HEADER = Buffer.from("302e020100300506032b657004220420", "hex");
const ED25519_FLAG = Buffer.from([0]);

function publicOf(secret: Buffer): Buffer {
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_HEADER, secret]),
    format: "der",
    type: "pkcs8",
  });
  const jwk = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(jwk.x ?? "", "base64url");
}

describe("the BLAKE2b of the check", () => {
  it("gives the RFC 7693 digest of abc and Node's blake2b512 at full length", () => {
    const abc = Buffer.from("abc");
    expect(blake2b(abc, 64).toString("hex")).toBe(
      createHash("blake2b512").update(abc).digest("hex"),
    );
    const long = Buffer.alloc(300, 7);
    expect(blake2b(long, 64).toString("hex")).toBe(
      createHash("blake2b512").update(long).digest("hex"),
    );
    expect(blake2b(abc, 32).toString("hex")).toBe(
      "bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319",
    );
  });
});

describe("the Sui vectors of the core", () => {
  it("are the four Ed25519 keys of RFC 8032", () => {
    expect(VECTORS.rfc8032).toHaveLength(4);
  });

  for (const vector of VECTORS.rfc8032) {
    it(`derive ${vector.address} and its key lines from the secret`, () => {
      const secret = Buffer.from(vector.secret, "hex");
      const key = publicOf(secret);
      expect(key.toString("hex")).toBe(vector.public);
      const account = blake2b(Buffer.concat([ED25519_FLAG, key]), 32);
      expect(`0x${account.toString("hex")}`).toBe(vector.address);
      const flagged = Buffer.concat([ED25519_FLAG, secret]);
      expect(bech32("suiprivkey", flagged)).toBe(vector.suiprivkey);
      expect(flagged.toString("base64")).toBe(vector.base64);
    });
  }
});
