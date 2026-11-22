// The TON vectors of the core (N05, ADR 0056) against an independent computation with Node's own Ed25519 and
// SHA-256: every RFC 8032 secret gives the public key, the secret key line, the account hash of its W5R1 wallet and
// both user-friendly addresses the core's vectors say. The vectors were written by unmodified @ton/ton; the core
// computes them with ed25519-dalek, its own cells and its own base64url form. This is a third, separate path.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Vector {
  secret: string;
  public: string;
  secretKey: string;
  account: string;
  address: string;
  bounceable: string;
}

const VECTORS: { rfc8032: Vector[] } = JSON.parse(
  readFileSync(
    new URL("../../apps/desktop/src-tauri/src/signer/ton/vectors.json", import.meta.url),
    "utf8",
  ),
);
/** PKCS #8 of an Ed25519 secret: this header and the 32 bytes. */
const PKCS8_HEADER = Buffer.from("302e020100300506032b657004220420", "hex");
/** The W5R1 code cell: the code hash toncenter reports for W5R1 wallets, and its depth. */
const W5R1_CODE = {
  hash: Buffer.from("20834b7b72b112147e1b2fb457b84e74d1a30f04f737d4f62a668e9552d2b72f", "hex"),
  depth: 6,
};
/** −239 (mainnet) XOR the client context 0x8000_0000 (workchain 0, version 0, subwallet 0). */
const W5R1_WALLET_ID = (-239 ^ 0x8000_0000) >>> 0;

function publicOf(secret: Buffer): Buffer {
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_HEADER, secret]),
    format: "der",
    type: "pkcs8",
  });
  return Buffer.from(createPublicKey(key).export({ format: "jwk" }).x ?? "", "base64url");
}

interface Hashed {
  hash: Buffer;
  depth: number;
}

/** An ordinary cell from a string of bits and its hashed children. */
function cell(bits: string, children: Hashed[]): Hashed {
  const padded = bits.length % 8 ? `${bits}1`.padEnd(Math.ceil(bits.length / 8) * 8, "0") : bits;
  const data = Buffer.from((padded.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const d2 = Math.floor(bits.length / 8) + Math.ceil(bits.length / 8);
  const depths = children.map((c) => Buffer.from([c.depth >> 8, c.depth & 0xff]));
  const hash = createHash("sha256")
    .update(Buffer.concat([Buffer.from([children.length, d2]), data, ...depths]))
    .update(Buffer.concat(children.map((c) => c.hash)))
    .digest();
  const depth = children.length ? 1 + Math.max(...children.map((c) => c.depth)) : 0;
  return { hash, depth };
}

const bitsOf = (bytes: Buffer) => [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
const u32 = (n: number) => n.toString(2).padStart(32, "0");

function accountOf(publicKey: Buffer): Buffer {
  const data = cell(`1${u32(0)}${u32(W5R1_WALLET_ID)}${bitsOf(publicKey)}0`, []);
  return cell("00110", [W5R1_CODE, data]).hash;
}

function crc16(bytes: Buffer): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function friendly(account: Buffer, tag: number): string {
  const body = Buffer.concat([Buffer.from([tag, 0]), account]);
  const sum = crc16(body);
  return Buffer.concat([body, Buffer.from([sum >> 8, sum & 0xff])]).toString("base64url");
}

describe("TON vectors", () => {
  it("has the four RFC 8032 keys", () => {
    expect(VECTORS.rfc8032).toHaveLength(4);
  });

  it.each(VECTORS.rfc8032)("$address is the W5R1 wallet of its key", (vector) => {
    const publicKey = publicOf(Buffer.from(vector.secret, "hex"));
    expect(publicKey.toString("hex")).toBe(vector.public);
    expect(vector.secretKey).toBe(`${vector.secret}${vector.public}`);
    const account = accountOf(publicKey);
    expect(account.toString("hex")).toBe(vector.account);
    expect(friendly(account, 0x51)).toBe(vector.address);
    expect(friendly(account, 0x11)).toBe(vector.bounceable);
  });

  it("knows the hash of an empty cell", () => {
    expect(cell("", []).hash.toString("hex")).toBe(
      "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7",
    );
  });
});
