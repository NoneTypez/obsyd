// `btc.tip`, `btc.balances` and `btc.history` of the sidecar (N03, ADR 0054) against a local Esplora that answers
// with the recorded pages of `test/fixtures/btc-data`.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { btcDataHandlers } from "./btc-data.ts";
import { failureCode, serve } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";

const FIXTURES = new URL("../test/fixtures/btc-data/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");
const README = JSON.parse(fixture("README.json")) as {
  wallet: string;
  other: string;
  nextAfter: string;
};
const WALLET = README.wallet;
const txid = (n: number) => n.toString(16).padStart(2, "0").repeat(32);

const handlers = btcDataHandlers();
const call = (method: string, params: unknown) => {
  const handler = handlers[method];
  if (!handler) throw new Error(`no handler ${method}`);
  return handler(params);
};

/** The recorded Esplora by path; every request it got is kept. */
async function esplora(seen: string[], status = () => 200) {
  return serve((request) => {
    const path = request.url ?? "";
    seen.push(path);
    if (path === "/api/blocks/tip/height")
      return [status(), "976940", { "content-type": "text/plain" }];
    if (path === `/api/address/${WALLET}`) return [status(), fixture("esplora-address.json")];
    if (path === `/api/address/${WALLET}/txs`) return [status(), fixture("esplora-txs-1.json")];
    if (path === `/api/address/${WALLET}/txs/chain/${README.nextAfter}`)
      return [status(), fixture("esplora-txs-chain-2.json")];
    return [404, "not found"];
  });
}

type Page = { items: Array<Record<string, unknown>>; next: string | null };

describe("btc.tip", () => {
  it("gives the height of the newest block", async () => {
    const seen: string[] = [];
    const apiUrl = `${await esplora(seen)}/api`;
    expect(await call("btc.tip", { apiUrl })).toEqual({ height: 976940 });
    expect(seen).toEqual(["/api/blocks/tip/height"]);
  });

  it("is a network failure when the explorer fails or answers anything but a number", async () => {
    const apiUrl = `${await esplora([], () => 503)}/api`;
    expect(await failureCode(() => call("btc.tip", { apiUrl }))).toBe(ErrorCode.NetworkUnavailable);
    const wrong = await serve(() => [200, "not a height"]);
    expect(await failureCode(() => call("btc.tip", { apiUrl: wrong }))).toBe(
      ErrorCode.NetworkUnavailable,
    );
  });
});

describe("btc.balances", () => {
  it("gives the four sums of every address as digits", async () => {
    const seen: string[] = [];
    const apiUrl = `${await esplora(seen)}/api`;
    expect(await call("btc.balances", { apiUrl, addresses: [WALLET] })).toEqual({
      balances: [{ funded: "150000", spent: "100000", mempoolFunded: "20000", mempoolSpent: "0" }],
    });
    expect(seen).toEqual([`/api/address/${WALLET}`]);
  });

  it("refuses anything but 1 to 25 mainnet P2WPKH addresses and a web address", async () => {
    const apiUrl = "http://127.0.0.1:9/api";
    for (const addresses of [
      [],
      Array(26).fill(WALLET),
      ["../blocks"],
      [WALLET.toUpperCase()],
      ["0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826"],
    ])
      expect(await failureCode(() => call("btc.balances", { apiUrl, addresses }))).toBe(
        ErrorCode.InvalidParams,
      );
    expect(
      await failureCode(() => call("btc.balances", { apiUrl: "file:///etc", addresses: [WALLET] })),
    ).toBe(ErrorCode.InvalidParams);
  });

  it("fails whole when one address cannot be read", async () => {
    const apiUrl = `${await esplora([])}/api`;
    const result = failureCode(() =>
      call("btc.balances", { apiUrl, addresses: [WALLET, README.other] }),
    );
    expect(await result).toBe(ErrorCode.NetworkUnavailable);
  });
});

describe("btc.history", () => {
  it("sums each transaction for the wallet and pages on by the last confirmed txid", async () => {
    const seen: string[] = [];
    const apiUrl = `${await esplora(seen)}/api`;
    const first = (await call("btc.history", { apiUrl, address: WALLET, after: null })) as Page;
    expect(seen[0]).toBe(`/api/address/${WALLET}/txs`);
    expect(first.items).toHaveLength(26);
    expect(first.items[0]).toEqual({
      txid: txid(1),
      confirmed: false,
      time: null,
      fee: "1000",
      received: "10001",
      spent: "0",
    });
    expect(first.items[1]).toEqual({
      txid: txid(2),
      confirmed: true,
      time: 1_795_000_000 - 1200,
      fee: "1000",
      received: "10002",
      spent: "0",
    });
    expect(first.next).toBe(txid(26));
    const second = (await call("btc.history", {
      apiUrl,
      address: WALLET,
      after: first.next,
    })) as Page;
    expect(seen[1]).toBe(`/api/address/${WALLET}/txs/chain/${txid(26)}`);
    expect(second.items.map(({ received, spent, fee }) => [received, spent, fee])).toEqual([
      ["30000", "100000", "1000"],
      ["49000", "50000", "1000"],
      ["312500000", "0", "0"],
    ]);
    expect(second.next).toBeNull();
  });

  it("refuses a cursor that is not a txid", async () => {
    const apiUrl = "http://127.0.0.1:9/api";
    for (const after of ["../x", txid(0xab).toUpperCase(), 5])
      expect(await failureCode(() => call("btc.history", { apiUrl, address: WALLET, after }))).toBe(
        ErrorCode.InvalidParams,
      );
  });

  it("is a network failure on a malformed page", async () => {
    const apiUrl = await serve(() => [200, JSON.stringify([{ txid: "zz" }])]);
    expect(
      await failureCode(() => call("btc.history", { apiUrl, address: WALLET, after: null })),
    ).toBe(ErrorCode.NetworkUnavailable);
  });
});
