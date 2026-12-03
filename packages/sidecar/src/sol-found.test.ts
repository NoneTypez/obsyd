// Every token of a Solana wallet (N09, ADR 0098): `sol.balances` hands back the mints outside the list too, reads the
// Token-2022 accounts only of the wallets the core names, and `sol.mintMeta` says what a mint is.
import { describe, expect, it } from "vitest";
import { failureCode } from "./evm-data.testing.ts";
import { ErrorCode } from "./rpc.ts";
import { ANSWERS, call, node, OTHER, type Request, USDC, WALLET } from "./sol-data.testing.ts";

const { found: FOUND, found2022: FOUND_2022 } = ANSWERS;

describe("sol.balances: tokens outside the list", () => {
  it("gives every other mint a wallet holds, with its decimals and program", async () => {
    const rpcUrl = await node([]);
    const answer = await call("sol.balances", {
      rpcUrl,
      addresses: [WALLET, OTHER],
      mints: [USDC],
    });
    expect(answer).toMatchObject({
      tokens: [["65000000"], ["0"]],
      others: [[{ mint: FOUND, amount: "1000", decimals: 0, program: "token" }], []],
    });
  });

  it("reads Token-2022 accounts only for the wallets it is told to", async () => {
    const seen: Request[] = [];
    const rpcUrl = await node(seen);
    const answer = await call("sol.balances", {
      rpcUrl,
      addresses: [WALLET, OTHER],
      mints: [USDC],
      token2022: [WALLET],
    });
    expect(answer).toMatchObject({
      others: [
        [
          { mint: FOUND, amount: "1000", decimals: 0, program: "token" },
          { mint: FOUND_2022, amount: "4200000000", decimals: 9, program: "token2022" },
        ],
        [],
      ],
    });
    expect(seen.filter((r) => r.method === "getTokenAccountsByOwner")).toHaveLength(3);
  });

  it("refuses a Token-2022 wallet that is not one of the wallets", async () => {
    const rpcUrl = await node([]);
    const params = { rpcUrl, addresses: [WALLET], mints: [], token2022: [OTHER] };
    expect(await failureCode(() => call("sol.balances", params))).toBe(ErrorCode.InvalidParams);
  });
});

describe("sol.mintMeta", () => {
  it("reads the decimals of each mint and the symbol of a Token-2022 metadata extension", async () => {
    const seen: Request[] = [];
    const rpcUrl = await node(seen);
    const answer = await call("sol.mintMeta", { rpcUrl, mints: [FOUND_2022, FOUND, OTHER] });
    expect(answer).toEqual({
      mints: [
        { decimals: 9, symbol: "FICT", program: "token2022" },
        { decimals: 0, symbol: null, program: "token" },
        { decimals: null, symbol: null, program: null },
      ],
    });
    expect(seen.map((r) => r.method)).toEqual(["getMultipleAccounts"]);
  });

  it("takes 1 to 100 base58 mints", async () => {
    const rpcUrl = await node([]);
    for (const mints of [[], Array(101).fill(FOUND), ["0xnope"]]) {
      expect(await failureCode(() => call("sol.mintMeta", { rpcUrl, mints }))).toBe(
        ErrorCode.InvalidParams,
      );
    }
  });
});
