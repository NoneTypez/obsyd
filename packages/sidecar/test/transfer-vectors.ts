// The signed requests of E10 (ADR 0068) as cases of `make-vectors.ts`, built from the same code the sidecar asks
// with (`src/exchange/funding.ts`): the read of the funding account and a transfer from trading to funding, on OKX
// and KuCoin, of the native coin of an EVM network and of a token. All values are fictional.
import { type TransferInput, transferCall } from "../src/exchange/funding.ts";
import type { WithdrawCase } from "./withdraw-vectors.ts";

const TRANSFERS: [string, TransferInput][] = [
  ["eth", { coin: "ETH", amount: "0.2502", clientId: "t0000000000000001" }],
  ["usdc", { coin: "USDC", amount: "151.5", clientId: "t0000000000000002" }],
];

/** `<exchange>-funding` (the read) and `<exchange>-transfer-<coin>`. */
export function transferCases(): WithdrawCase[] {
  const cases: WithdrawCase[] = [
    { name: "okx-funding", exchange: "okx", call: "privateGetAssetBalances", params: {} },
    {
      name: "kucoin-funding",
      exchange: "kucoin",
      call: "privateGetAccounts",
      params: { type: "main" },
    },
  ];
  for (const exchange of ["okx", "kucoin"] as const) {
    for (const [kind, transfer] of TRANSFERS) {
      const { method, params } = transferCall(exchange, transfer);
      cases.push({ name: `${exchange}-transfer-${kind}`, exchange, call: method, params });
    }
  }
  return cases;
}
