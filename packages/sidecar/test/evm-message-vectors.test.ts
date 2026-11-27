// The EIP-191 vectors of the core (PL07) are what unmodified viem produces: the generator is run again and its output
// must equal the file the Rust tests read. A changed viem or a hand-edited file fails here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeMessageVectors } from "./make-evm-message-vectors.ts";

const FILE = new URL(
  "../../../apps/desktop/src-tauri/src/signer/evm/message_vectors.json",
  import.meta.url,
);

describe("EVM message vectors", () => {
  it("equal what viem signs today", async () => {
    const stored = JSON.parse(readFileSync(FILE, "utf8"));
    expect(stored).toEqual(await makeMessageVectors());
  });

  it("reach the longest message the core signs", async () => {
    const { vectors } = await makeMessageVectors();
    expect(Math.max(...vectors.map((vector) => vector.bytes))).toBe(2048);
    for (const vector of vectors) expect(vector.signature).toMatch(/^0x[0-9a-f]{128}(1b|1c)$/);
  });
});
