import { createPrivateKey, createPublicKey } from "node:crypto";

// A Solana keypair literal for check:secrets (N04): 64 bytes, in base58 or as a solana-keygen array, whose second
// half is the Ed25519 public key of the first. A transaction signature is 64 bytes too, but its halves never match,
// so only a real keypair is flagged.

const BASE58_WORD = /\b[1-9A-HJ-NP-Za-km-z]{86,88}\b/g;
const BYTE_ARRAY = /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/g;
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** PKCS #8 of an Ed25519 secret: this header and the 32 bytes. */
const PKCS8_HEADER = Buffer.from("302e020100300506032b657004220420", "hex");

function base58(word: string): Buffer {
  let number = 0n;
  for (const char of word) number = number * 58n + BigInt(ALPHABET.indexOf(char));
  const hex = number.toString(16);
  const body = Buffer.from(hex.length % 2 ? `0${hex}` : hex, "hex");
  const zeros = word.length - word.replace(/^1+/, "").length;
  return Buffer.concat([Buffer.alloc(zeros), number === 0n ? Buffer.alloc(0) : body]);
}

/** 64 bytes whose second half is the Ed25519 public key of the first (Solana and TON keep keys this way). */
export function isKeypair(bytes: Buffer): boolean {
  if (bytes.length !== 64) return false;
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_HEADER, bytes.subarray(0, 32)]),
    format: "der",
    type: "pkcs8",
  });
  const x = createPublicKey(key).export({ format: "jwk" }).x ?? "";
  return Buffer.from(x, "base64url").equals(bytes.subarray(32));
}

/** Every Solana keypair written in the line. */
export function solanaKeypairs(code: string): string[] {
  const words = [...code.matchAll(BASE58_WORD)].map((m) => m[0]);
  const arrays = [...code.matchAll(BYTE_ARRAY)].map((m) => m[0]);
  const fromArray = (text: string) => {
    const numbers = text
      .replace(/[[\]\s]/g, "")
      .split(",")
      .map(Number);
    return numbers.every((n) => n <= 255) ? Buffer.from(numbers) : Buffer.alloc(0);
  };
  return [
    ...words.filter((word) => isKeypair(base58(word))),
    ...arrays.filter((text) => isKeypair(fromArray(text))),
  ];
}
