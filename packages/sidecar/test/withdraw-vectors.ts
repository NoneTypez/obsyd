import { createExchange, type ExchangeId } from "../src/exchange/create.ts";
import { type WithdrawInput, withdrawCall } from "../src/exchange/withdraw.ts";

/** A case of `make-vectors.ts`: the implicit ccxt method and its parameters. */
export interface WithdrawCase {
  name: string;
  exchange: ExchangeId;
  call: string;
  params: Record<string, string | number>;
}

/** The time Bybit carries in the body of a withdrawal: the nonce of the vectors. */
const NOW = 1_700_000_000_000;

// The withdrawals of E06, exactly as the sidecar writes them (`src/exchange/withdraw.ts`): the native coin of an
// EVM network, a token, and a coin of a network with another form of address. All addresses are fictional.
const EXCHANGES: ExchangeId[] = ["binance", "bybit", "okx", "kucoin", "gate", "mexc", "bingx"];
const WITHDRAWALS: [string, WithdrawInput][] = [
  [
    "eth",
    {
      coin: "ETH",
      network: "ARBONE",
      address: "0x00000000000000000000000000000000000E0601",
      amount: "0.25",
      clientId: "w0000000000000001",
    },
  ],
  [
    "usdc",
    {
      coin: "USDC",
      network: "ERC20",
      address: "0x00000000000000000000000000000000000E0602",
      amount: "150",
      clientId: "w0000000000000002",
    },
  ],
  [
    "sol",
    {
      coin: "SOL",
      network: "SOL",
      address: "E0603FictionaLSoLanaAddressXXXXXXXXXXXXXXXXX",
      amount: "1.5",
      clientId: "w0000000000000003",
    },
  ],
];

/** The withdrawal cases of the vectors: each exchange with withdrawals, each withdrawal of `WITHDRAWALS`. */
export function withdrawCases(): WithdrawCase[] {
  const cases: WithdrawCase[] = [];
  for (const exchange of EXCHANGES) {
    for (const [kind, withdrawal] of WITHDRAWALS) {
      const { method, params } = withdrawCall(exchange, createExchange(exchange), withdrawal, NOW);
      cases.push({ name: `${exchange}-withdraw-${kind}`, exchange, call: method, params });
    }
  }
  return cases;
}
