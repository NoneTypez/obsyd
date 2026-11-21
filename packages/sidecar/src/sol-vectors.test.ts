// The Solana vectors of the core (N04, ADR 0055) against Node's own Ed25519: every RFC 8032 secret gives the public
// key, the address and the keypair line the core's vectors say. The core derives them with ed25519-dalek and its own
// base58; this is the independent check.
import { createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Vector {
  secret: string;
  public: string;
  address: string;
  keypair: string;
}

const VECTORS: { rfc8032: Vector[] } = JSON.parse(
  readFileSync(
    new URL("../../../apps/desktop/src-tauri/src/signer/solana/vectors.json", import.meta.url),
    "utf8",
  ),
);
/** PKCS #8 of an Ed25519 secret: this header and the 32 bytes. */
const PKCS8_HEADER = Buffer.from("302e020100300506032b657004220420", "hex");
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58(bytes: Buffer): string {
  let number = BigInt(`0x${bytes.toString("hex") || "0"}`);
  let text = "";
  while (number > 0n) {
    text = ALPHABET[Number(number % 58n)] + text;
    number /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
}

function publicOf(secret: Buffer): Buffer {
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_HEADER, secret]),
    format: "der",
    type: "pkcs8",
  });
  const jwk = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(jwk.x ?? "", "base64url");
}

describe("the Solana vectors of the core", () => {
  it("are the four Ed25519 keys of RFC 8032", () => {
    expect(VECTORS.rfc8032).toHaveLength(4);
  });

  for (const vector of VECTORS.rfc8032) {
    it(`derive ${vector.address} from its secret`, () => {
      const secret = Buffer.from(vector.secret, "hex");
      const key = publicOf(secret);
      expect(key.toString("hex")).toBe(vector.public);
      expect(base58(key)).toBe(vector.address);
      expect(base58(Buffer.concat([secret, key]))).toBe(vector.keypair);
    });
  }
});
