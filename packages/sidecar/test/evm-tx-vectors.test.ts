// The EIP-1559 vectors of the core (RN01a, ADR 0051) are what unmodified viem produces: the generator is run again
// and its output must equal the file the Rust tests read. A changed viem or a hand-edited file fails here.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeVectors } from "./make-evm-tx-vectors.ts";

const FILE = new URL(
  "../../../apps/desktop/src-tauri/src/signer/evm/tx_vectors.json",
  import.meta.url,
);

describe("EVM transaction vectors", () => {
  it("equal what viem signs today", async () => {
    const stored = JSON.parse(readFileSync(FILE, "utf8"));
    expect(stored).toEqual(await makeVectors());
  });

  it("cover a native transfer, a token transfer and an approve", async () => {
    const { vectors } = await makeVectors();
    const names = vectors.map((vector) => vector.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "native-ethereum",
        "token-transfer-arbitrum",
        "token-approve-optimism",
      ]),
    );
    for (const vector of vectors) expect(vector.raw.startsWith("0x02")).toBe(true);
  });
});
