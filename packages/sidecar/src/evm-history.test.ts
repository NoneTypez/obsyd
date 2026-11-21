// `evm.history` of the sidecar (N02, ADR 0038) against a local explorer that answers with the recorded
// Blockscout v2 pages.
import { describe, expect, it, vi } from "vitest";
import { call, failureCode, fixture, serve, WALLET } from "./evm-data.testing.ts";
import { EXPLORER_PAUSE_MS } from "./evm-data.ts";
import { ErrorCode } from "./rpc.ts";

/** The recorded explorer: pages by path and cursor; every request it got is kept. */
async function explorer(seen: string[], status = () => 200) {
  return serve((request) => {
    const url = request.url ?? "";
    seen.push(url);
    if (url.includes("/token-transfers"))
      return [status(), fixture("blockscout-token-transfers-1.json")];
    const page = url.includes("block_number=108") ? 2 : 1;
    return [status(), fixture(`blockscout-transactions-${page}.json`)];
  });
}

describe("evm.history", () => {
  it("gives a page of transactions with only the fields the core reads, and the cursor of the next", async () => {
    const seen: string[] = [];
    const apiUrl = await explorer(seen);
    const first = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: null,
    })) as {
      items: Array<Record<string, unknown>>;
      next: Record<string, unknown> | null;
    };
    expect(seen[0]).toBe(`/api/v2/addresses/${WALLET}/transactions`);
    expect(first.items).toHaveLength(3);
    expect(first.items[0]).toEqual({
      hash: `0x${"1".repeat(64)}`,
      from: WALLET,
      to: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
      value: "250000000000000000",
      fee: "21000000000000",
      status: "ok",
      timestamp: "2026-11-10T12:00:00.000000Z",
    });
    expect(first.next).toEqual({ block_number: 108, index: 3, items_count: 50 });
    const second = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: first.next,
    })) as {
      items: Array<Record<string, unknown>>;
      next: unknown;
    };
    expect(seen[1]).toBe(
      `/api/v2/addresses/${WALLET}/transactions?block_number=108&index=3&items_count=50`,
    );
    expect(second.items[1]).toMatchObject({ status: null, timestamp: null, fee: null });
    expect(second.next).toBeNull();
  });

  it("gives ERC-20 transfers with the token contract and its decimals, never its name", async () => {
    const seen: string[] = [];
    const apiUrl = await explorer(seen);
    const page = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "tokenTransfers",
      cursor: null,
    })) as {
      items: Array<Record<string, unknown>>;
    };
    expect(seen[0]).toBe(`/api/v2/addresses/${WALLET}/token-transfers?type=ERC-20`);
    expect(page.items[2]).toEqual({
      hash: `0x${"7".repeat(64)}`,
      from: "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
      to: WALLET,
      value: "1000",
      decimals: "18",
      token: "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
      timestamp: "2026-11-10T13:00:00.000000Z",
    });
    expect(JSON.stringify(page)).not.toContain("scam.example");
  });

  it("waits out one rate limit and asks again, and gives up on the second", async () => {
    const seen: string[] = [];
    let answers = 0;
    const apiUrl = await serve((request) => {
      seen.push(request.url ?? "");
      answers += 1;
      if (answers === 1) return [429, "", { "x-ratelimit-reset": "50" }];
      return [200, fixture("blockscout-transactions-2.json")];
    });
    const page = (await call("evm.history", {
      apiUrl,
      address: WALLET,
      kind: "transactions",
      cursor: null,
    })) as {
      items: unknown[];
    };
    expect(page.items).toHaveLength(2);
    expect(seen).toHaveLength(2);
    const limited = await serve(() => [429, "", { "x-ratelimit-reset": "10" }]);
    const code = await failureCode(() =>
      call("evm.history", { apiUrl: limited, address: WALLET, kind: "transactions", cursor: null }),
    );
    expect(code).toBe(ErrorCode.NetworkUnavailable);
  });

  it("keeps a pause between two requests to one explorer", async () => {
    // The times the requests are sent: what the pacing promises. The server's arrival times also carry the
    // connection set-up of the first request, which a loaded machine stretches (CI saw 322 ms). 10 ms is the timer
    // granularity: the first request leaves after a zero sleep, the second on its timer.
    const times: number[] = [];
    const send = globalThis.fetch;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation((...args) => {
      times.push(Date.now());
      return send(...args);
    });
    try {
      const apiUrl = await serve(() => [200, fixture("blockscout-transactions-2.json")]);
      const params = { apiUrl, address: WALLET, kind: "transactions", cursor: null };
      await call("evm.history", params);
      await call("evm.history", params);
    } finally {
      spy.mockRestore();
    }
    expect(times).toHaveLength(2);
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(EXPLORER_PAUSE_MS - 10);
  });

  it("answers -32018 on an error status or a malformed page", async () => {
    for (const [status, body] of [
      [500, "{}"],
      [200, "not json"],
      [200, JSON.stringify({ items: [{ hash: 7 }], next_page_params: null })],
      [200, JSON.stringify({ next_page_params: null })],
    ] as const) {
      const apiUrl = await serve(() => [status, body]);
      const code = await failureCode(() =>
        call("evm.history", { apiUrl, address: WALLET, kind: "transactions", cursor: null }),
      );
      expect(code, body).toBe(ErrorCode.NetworkUnavailable);
    }
  });

  it("takes only an explorer address, a wallet address, a known kind and a flat cursor", async () => {
    const base = {
      apiUrl: "http://127.0.0.1:1",
      address: WALLET,
      kind: "transactions",
      cursor: null,
    };
    const bad = [
      { ...base, apiUrl: "ftp://x" },
      { ...base, address: "0x1" },
      { ...base, kind: "internal" },
      { ...base, cursor: { nested: { a: 1 } } },
      { ...base, cursor: [1] },
    ];
    for (const params of bad) {
      expect(await failureCode(() => call("evm.history", params))).toBe(ErrorCode.InvalidParams);
    }
  });
});
