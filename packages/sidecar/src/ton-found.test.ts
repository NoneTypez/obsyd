// What a jetton is (N09, ADR 0098): `ton.jettonMeta` reads the symbol and decimals of many masters in one request.
import { describe, expect, it } from "vitest";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { tonFoundHandlers } from "./ton-found.ts";

const handlers = tonFoundHandlers();
const call = (params: unknown) => {
  const handler = handlers["ton.jettonMeta"];
  if (!handler) throw new Error("no handler");
  return handler(params);
};
const JETTON = `0:${"5e".repeat(32)}`;
const UNKNOWN = `0:${"7a".repeat(32)}`;
const ANSWER = {
  jetton_masters: [{ address: `0:${"5E".repeat(32)}` }],
  metadata: {
    [`0:${"5E".repeat(32)}`]: {
      token_info: [{ type: "jetton_masters", symbol: "TJET", extra: { decimals: "9" } }],
    },
    [`0:${"6B".repeat(32)}`]: { token_info: [{ type: "jetton_wallets" }] },
  },
};

describe("ton.jettonMeta", () => {
  it("gives the symbol and decimals of each master the API knows, null otherwise, in one request", async () => {
    const seen: URL[] = [];
    const server = await serve((request) => {
      seen.push(new URL(request.url ?? "", "http://local"));
      return [200, JSON.stringify(ANSWER)];
    });
    const answer = await call({ apiUrl: `${server}/api/v3`, masters: [JETTON, UNKNOWN] });
    expect(answer).toEqual({
      masters: [
        { symbol: "TJET", decimals: 9 },
        { symbol: null, decimals: null },
      ],
    });
    expect(seen.map((u) => u.pathname)).toEqual(["/api/v3/jetton/masters"]);
    expect(seen[0]?.searchParams.getAll("address")).toEqual([JETTON, UNKNOWN]);
  });

  it("takes 1 to 50 raw masters and fails with the API", async () => {
    const apiUrl = "http://127.0.0.1:9/api/v3";
    for (const masters of [[], ["EQ-not-raw"], Array.from({ length: 51 }, () => JETTON)]) {
      expect(await failureCode(() => call({ apiUrl, masters }))).toBe(ErrorCode.InvalidParams);
    }
    const down = await serve(() => [500, "down"]);
    expect(await failureCode(() => call({ apiUrl: `${down}/api/v3`, masters: [JETTON] }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});
