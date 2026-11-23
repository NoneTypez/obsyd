import type {
  TransferOptions,
  TransferPlan,
  TransferPlanRequest,
  TransferScope,
  TransfersService,
  TransferToken,
} from "../transfers-service";
import { demoAddresses } from "./exchange-addresses-demo";
import { demoExchanges } from "./exchanges-demo";
import { type AmountKind, amountFor, fitOf, parseAmount } from "./transfer-amount";
import {
  accountTokens,
  commonTokens,
  type DemoToken,
  type DemoWallet,
  demoTransferWallets,
  hasAddress,
  reserveOf,
  transferAccounts,
  walletBalance,
} from "./transfer-demo";

/** The names of the exchanges (proper names, the same in every language). */
const NAMES: Record<string, string> = {
  ...{ binance: "Binance", bybit: "Bybit", okx: "OKX", kucoin: "KuCoin" },
  ...{ gate: "Gate", mexc: "MEXC", bingx: "BingX", htx: "HTX" },
};
/** The words of both languages for the whole balance (`tx.amount.words`). */
const ALL_WORDS = ["all", "max", "всё", "все"];
const KINDS: Record<AmountKind, TransferPlan["kind"]> = {
  exact: "exact",
  percent: "percent",
  range: "range",
  "range-percent": "rangePercent",
  all: "all",
};

/** A float of the demo as exact digits and a scale, the way the core sends amounts. */
function exact(value: number) {
  const [whole = "0", fraction = ""] = String(Number(value.toFixed(8))).split(".");
  return { raw: BigInt(`${whole}${fraction}`).toString(), decimals: fraction.length };
}

/** The chosen wallets, or (from an exchange card) every wallet with its own address there. A wallet of the
 * reference addresses tab is found by its label; one the wallets list does not have holds nothing. */
function walletsOf(scope: Pick<TransferScope, "walletIds" | "exchange">): DemoWallet[] {
  const all = demoTransferWallets();
  const ids = scope.walletIds;
  if (!ids) return all.filter((wallet) => hasAddress(wallet, scope.exchange));
  const bound = demoAddresses("normal").wallets;
  return ids.flatMap((id) => {
    const listed = all.find((wallet) => wallet.id === id);
    if (listed) return [listed];
    const row = bound.find((wallet) => wallet.id === id);
    if (!row) return [];
    const same = all.find((wallet) => wallet.label === row.label);
    return [same ?? { id: row.id, chain: row.chain, label: row.label, usd: 0 }];
  });
}

function accountOf(scope: Pick<TransferScope, "accountId" | "exchange">) {
  const accounts = transferAccounts(scope.exchange);
  return accounts.find((account) => account.id === scope.accountId) ?? accounts[0];
}

/** The tokens of the transfer: what the wallets hold together, or what the paying account has free. */
function tokensOf(scope: TransferScope, wallets: DemoWallet[]): DemoToken[] {
  if (scope.direction === "deposit") return commonTokens(wallets);
  return accountTokens(scope.exchange, accountOf(scope)?.id ?? "");
}

function optionsOf(scope: TransferScope): TransferOptions {
  const wallets = walletsOf(scope);
  const withdraw = scope.direction === "withdraw";
  const single = wallets.length === 1 ? wallets[0] : undefined;
  const account = accountOf(scope);
  const available = (token: DemoToken) => {
    if (withdraw) return exact(token.balance);
    return single ? exact(walletBalance(single, token.sym)) : null;
  };
  const tokens: TransferToken[] = tokensOf(scope, wallets).map((token) => ({
    key: token.sym,
    asset: token.sym,
    network: "",
    showsNetwork: false,
    decimals: token.dec,
    available: available(token),
  }));
  return {
    wallets: wallets.length,
    walletLabel: single?.label ?? null,
    exchanges: demoExchanges()
      .filter((row) => !(withdraw && row.status === "down"))
      .map((row) => ({ id: row.exchange, name: NAMES[row.exchange] ?? row.exchange })),
    accounts: transferAccounts(scope.exchange).map((a) => ({
      id: a.id,
      label: a.label,
      main: a.kind === "main",
    })),
    accountId: withdraw ? (account?.id ?? null) : null,
    // The reference draws its withdrawal from the main account without a word about its key: the right is
    // told only for an account the person chose.
    withdrawRight: withdraw && scope.accountId ? (account?.rights.withdraw ?? null) : null,
    supported: !(withdraw && scope.exchange === "htx"),
    tokens,
  };
}

const ERRORS: Record<string, string> = {
  empty: "AmountEmpty",
  syntax: "AmountSyntax",
  mixed: "AmountMixed",
  order: "AmountOrder",
  percent: "AmountPercent",
  zero: "AmountZero",
  decimals: "AmountDecimals",
};

function planOf(request: TransferPlanRequest): TransferPlan {
  const options = optionsOf(request);
  const token = options.tokens.find((candidate) => candidate.key === request.token);
  if (!token) throw "UnknownToken";
  if (options.withdrawRight === false) throw "NoWithdrawRight";
  const parsed = parseAmount(request.amount, ALL_WORDS, token.decimals);
  if (typeof parsed === "string") throw ERRORS[parsed] ?? "BadAmount";
  const deposit = request.direction === "deposit";
  const wallets = walletsOf(request);
  const sending = deposit ? wallets.filter((w) => hasAddress(w, request.exchange)) : wallets;
  const free = token.available ? Number(token.available.raw) / 10 ** token.available.decimals : 0;
  const reserve = deposit ? reserveOf(token.asset) : 0;
  let total = 0;
  let ready = 0;
  for (const wallet of sending) {
    const balance = deposit ? walletBalance(wallet, token.asset) : free;
    const draw = { roll: request.roll, key: wallet.id, maxDecimals: token.decimals, reserve };
    const amount = amountFor(parsed, balance, draw);
    if (fitOf(parsed, amount, balance, reserve) !== "ok") continue;
    total += amount;
    ready += 1;
  }
  const over = !deposit && total > free + 1e-9;
  const all = parsed.kind === "all";
  return {
    kind: KINDS[parsed.kind],
    from: all ? null : exact(parsed.from),
    to: parsed.to === null ? null : exact(parsed.to),
    reserve: all && reserve > 0 ? exact(reserve) : null,
    total: exact(total),
    ready,
    short: sending.length - ready,
    noAddress: wallets.length - sending.length,
    otherNetwork: 0,
    over,
    available: deposit ? null : token.available,
    valid: ready > 0 && !over,
  };
}

/**
 * The transfers in the browser: the wallets, accounts and tokens of the reference, and the smart amount of the
 * prototype. Nothing is sent: the dialog only says what a transfer would be.
 */
export function createStubTransfers(): TransfersService {
  return {
    options: async (scope) => optionsOf(scope),
    plan: async (request) => planOf(request),
  };
}
