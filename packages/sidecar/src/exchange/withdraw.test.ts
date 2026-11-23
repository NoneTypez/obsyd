import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { createExchange, type ExchangeId } from "./create.ts";
import { delegateSigning, type SignCall, type SignedRequest } from "./delegate.ts";
import { caller } from "./read.ts";
import {
  readWithdrawal,
  submitWithdrawal,
  type WithdrawInput,
  withdrawCall,
} from "./withdraw.ts";

const WITHDRAW_EXCHANGES = ["binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx"] as const;

interface Fixture {
  answers: Record<string, unknown>;
  withdrawRoute: string;
  withdrawRejected: { status: number; body: unknown };
  expected: { withdrawal: { id: string } };
}

const load = (name: string): Fixture =>
  JSON.parse(
    readFileSync(new URL(`../../test/fixtures/exchanges/${name}.json`, import.meta.url), "utf8"),
  ) as Fixture;

const ADDRESS = "0x00000000000000000000000000000000000E0601";
const NOW = 1_700_000_000_000;

const ETH: WithdrawInput = {
  coin: "ETH",
  network: "ARBONE",
  address: ADDRESS,
  amount: "0.25",
  clientId: "w0000000000000001",
};

/** Real ccxt; the core's signature is a stand-in, the answer comes from the recorded answers. */
function withdrawing(id: ExchangeId, answers: Record<string, unknown>) {
  const calls: SignCall[] = [];
  const exchange = createExchange(id, "http://stub.test");
  delegateSigning(exchange, {
    exchange: id,
    account: "a",
    run: "run-1",
    sign: async (call) => {
      calls.push(call);
      const fill = (text: string) => text.replaceAll(/OBSYD_[A-Z_]+/g, "x");
      const headers = Object.fromEntries(
        Object.entries(call.request.headers).map(([name, value]) => [name, fill(value)]),
      );
      const body = call.request.body === null ? null : fill(call.request.body);
      const signed: SignedRequest = { url: fill(call.request.url), headers, body };
      return signed;
    },
    send: async (url, method) => answers[`${method} ${new URL(url).pathname}`],
  });
  return { exchange, calls };
}

describe("a withdrawal to a wallet", () => {
  it.each(WITHDRAW_EXCHANGES)(
    "%s: goes to the core inside its run, on the exchange's withdrawal path, and reads the id",
    async (id) => {
      const recorded = load(id);
      const { exchange, calls } = withdrawing(id, recorded.answers);
      const done = await submitWithdrawal(id, exchange, caller(exchange), ETH, NOW);
      expect(done).toEqual(recorded.expected.withdrawal);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.run).toBe("run-1");
      const request = calls[0]?.request;
      const route = `${request?.method} ${new URL(request?.url ?? "").pathname}`;
      expect(route).toBe(recorded.withdrawRoute);
      const sent = decodeURIComponent(`${request?.url}${request?.body ?? ""}`);
      expect(sent).toContain(ADDRESS);
      expect(sent).toContain("0.25");
    },
  );

  it.each(WITHDRAW_EXCHANGES)("%s: an answer without an id is a refusal", (id) => {
    expect(() => readWithdrawal(id, load(id).withdrawRejected.body)).toThrow(RpcFailure);
  });

  it("writes the amount and the address as the core gave them, and always names the network", () => {
    for (const id of WITHDRAW_EXCHANGES) {
      const exchange = createExchange(id, "http://stub.test");
      const { params } = withdrawCall(id, exchange, ETH, NOW);
      const values = Object.values(params);
      expect(values, id).toContain("0.25");
      expect(values, id).toContain(ADDRESS);
      const network = params.network ?? params.chain ?? params.netWork;
      expect(typeof network === "string" && network !== "", id).toBe(true);
    }
  });

  it("carries the core's id of the request wherever the exchange takes one", () => {
    const field: Record<string, string | undefined> = {
      binance: "withdrawOrderId",
      mexc: "withdrawOrderId",
      bingx: "withdrawOrderId",
      bybit: "requestId",
      okx: "clientId",
      gate: "withdraw_order_id",
      kucoin: undefined,
    };
    for (const id of WITHDRAW_EXCHANGES) {
      const { params } = withdrawCall(id, createExchange(id, "http://stub.test"), ETH, NOW);
      const name = field[id];
      if (name === undefined) expect(Object.values(params)).not.toContain(ETH.clientId);
      else expect(params[name], id).toBe(ETH.clientId);
    }
  });

  it("pays out on chain from the account the balances are read from, never as an inner transfer", () => {
    const call = (id: ExchangeId) =>
      withdrawCall(id, createExchange(id, "http://stub.test"), ETH, NOW).params;
    expect(call("binance")).toMatchObject({ walletType: "0" });
    expect(call("bybit")).toMatchObject({ accountType: "UTA", forceChain: 1, timestamp: NOW });
    expect(call("okx")).toMatchObject({ dest: "4", chain: "ETH-Arbitrum One" });
    expect(call("kucoin")).toMatchObject({ withdrawType: "ADDRESS" });
    expect(call("bingx")).toMatchObject({ walletType: "1" });
    for (const id of WITHDRAW_EXCHANGES) {
      const names = Object.keys(call(id));
      for (const memo of ["memo", "tag", "addressTag", "isInner", "fee"]) {
        expect(names, id).not.toContain(memo);
      }
    }
  });

  it("refuses HTX: its signature does not cover the withdrawal", () => {
    const exchange = createExchange("htx", "http://stub.test");
    expect(() => withdrawCall("htx", exchange, ETH, NOW)).toThrow(
      expect.objectContaining({ code: ErrorCode.OperationNotAllowed }),
    );
  });
});
