import { describe, expect, it } from "vitest";
import { evmHandlers } from "../evm.ts";
import { serve } from "../evm-data.testing.ts";
import { pacedFetch } from "../evm-data.ts";
import { GATE } from "./gate.ts";

const hostOf = (url: string) => new URL(url).host;
const counted = (url: string) => GATE.usage().find((row) => row.host === hostOf(url))?.used ?? 0;

describe("the paths that go through the gate (S02)", () => {
  it("counts a node's JSON-RPC sent by viem", async () => {
    const rpcUrl = await serve(() => [200, '{"jsonrpc":"2.0","id":0,"result":"0x1"}']);
    await evmHandlers()["evm.chainId"]?.({ rpcUrl });
    expect(counted(rpcUrl)).toBeGreaterThan(0);
  });

  it("counts a request of an explorer, Esplora, toncenter, Sui or Cosmos", async () => {
    const apiUrl = await serve(() => [200, "{}"]);
    await pacedFetch(0)(`${apiUrl}/api/v2/stats`);
    expect(counted(apiUrl)).toBe(1);
  });

  it("waits out a 429 of an explorer through the gate and backs the host off", async () => {
    let answers = 0;
    const apiUrl = await serve(() =>
      ++answers === 1 ? [429, "", { "retry-after": "0" }] : [200, "{}"],
    );
    const answer = await pacedFetch(0)(`${apiUrl}/x`);
    expect(answer.status).toBe(200);
    expect(answers).toBe(2);
  });
});
