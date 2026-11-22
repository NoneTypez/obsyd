// The Cosmos vectors of the core (N06, ADR 0057) against an independent computation with Node's own secp256k1,
// SHA-256 and RIPEMD-160 and a bech32 encoder written here from BIP-173: every key of the public test mnemonic gives
// the compressed public key and the account address the core's vectors say. The vectors were written by unmodified
// @cosmjs; the core computes them with k256, sha2, ripemd and the bech32 crate. This is a third, separate path.
import { createECDH, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Vector {
  path: string;
  key: string;
  pubkey: string;
  address: string;
}

const VECTORS: { mnemonic: Vector[] } = JSON.parse(
  readFileSync(
    new URL("../../apps/desktop/src-tauri/src/signer/cosmos/vectors.json", import.meta.url),
    "utf8",
  ),
);
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let check = 1;
  for (const value of values) {
    const top = check >>> 25;
    check = ((check & 0x1ffffff) << 5) ^ value;
    GENERATOR.forEach((g, i) => {
      if ((top >>> i) & 1) check ^= g;
    });
  }
  return check >>> 0;
}

/** 8-bit bytes regrouped as 5-bit words, the last one padded with zeros. */
function words(bytes: Buffer): number[] {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
  const padded = bits.padEnd(Math.ceil(bits.length / 5) * 5, "0");
  return (padded.match(/.{5}/g) ?? []).map((w) => Number.parseInt(w, 2));
}

/** BIP-173 bech32 with the classic constant 1. */
function bech32(hrp: string, data: Buffer): string {
  const expanded = [...hrp].map((c) => c.charCodeAt(0));
  const prefix = [...expanded.map((c) => c >> 5), 0, ...expanded.map((c) => c & 31)];
  const body = words(data);
  const mod = polymod([...prefix, ...body, 0, 0, 0, 0, 0, 0]) ^ 1;
  const sum = [0, 1, 2, 3, 4, 5].map((i) => (mod >>> (5 * (5 - i))) & 31);
  return `${hrp}1${[...body, ...sum].map((w) => CHARSET[w]).join("")}`;
}

function publicOf(key: string): Buffer {
  const ecdh = createECDH("secp256k1");
  ecdh.setPrivateKey(Buffer.from(key, "hex"));
  return ecdh.getPublicKey(null, "compressed");
}

const hash160 = (bytes: Buffer) =>
  createHash("ripemd160").update(createHash("sha256").update(bytes).digest()).digest();

describe("Cosmos vectors", () => {
  it("has three keys of the test mnemonic", () => {
    expect(VECTORS.mnemonic.map((v) => v.path)).toEqual([
      "m/44'/118'/0'/0/0",
      "m/44'/118'/0'/0/1",
      "m/44'/118'/0'/0/2",
    ]);
  });

  it.each(VECTORS.mnemonic)("$address is the account of its key", (vector) => {
    const publicKey = publicOf(vector.key);
    expect(publicKey.toString("hex")).toBe(vector.pubkey);
    expect(bech32("cosmos", hash160(publicKey))).toBe(vector.address);
  });

  it("writes the BIP-173 example of an empty program", () => {
    expect(bech32("a", Buffer.alloc(0))).toBe("a12uel5l");
  });
});
