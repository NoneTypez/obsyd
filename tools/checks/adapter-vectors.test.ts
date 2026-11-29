// The adapter signing vectors of the core (E09, ADR 0091) against Node's own HMAC: each case gives the URL and the
// headers the vectors say. The core builds them with the vault's HMAC; this is the independent check.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Case, encode, type Signed, sign } from "./adapter-sign.ts";

const FILE: { vectors: (Case & { expected: Signed })[] } = JSON.parse(
  readFileSync(
    new URL(
      "../../apps/desktop/src-tauri/src/signer/exchange/adapter_vectors.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

describe("the adapter signing vectors", () => {
  it("are what node:crypto signs", () => {
    expect(FILE.vectors.length).toBeGreaterThanOrEqual(4);
    for (const { expected, ...input } of FILE.vectors) {
      expect(sign(input), input.name).toEqual(expected);
    }
  });

  it("encode the query by RFC 3986", () => {
    expect(encode("a b/c+d=é!*")).toBe("a%20b%2Fc%2Bd%3D%C3%A9%21%2A");
    expect(encode("A-z_0.9~")).toBe("A-z_0.9~");
  });
});
