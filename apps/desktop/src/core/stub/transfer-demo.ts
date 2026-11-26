import { demoAccounts } from "./exchange-accounts-demo";
import { demoAddresses } from "./exchange-addresses-demo";
import { demoBalances } from "./exchange-balances-demo";
import { demoExchanges } from "./exchanges-demo";
import { demoProfiles } from "./profiles-demo";
import { demoWalletPanel } from "./wallet-panel-demo";
import { CHAIN_LABEL, demoWallets } from "./wallets-demo";

// The transfers of the reference (prototype txdata.js and amount.js, which the test compares): what each demo
// wallet holds, which wallets have an address on which exchange, what an exchange account can pay out, and the
// smart amount. Demo values in floats, as the prototype computes them — the stub core only draws the reference;
// the Rust core decides real amounts in exact decimals (`commands/exchange_transfer/amount.rs`).

/** What a wallet of each chain holds: symbol and its share of the wallet's value. */
const MIX: Record<string, [string, number][]> = {
  evm: [
    ["ETH", 0.58],
    ["USDC", 0.26],
    ["BNB", 0.04],
    ["ARB", 0.08],
    ["OP", 0.04],
  ],
  solana: [
    ["SOL", 0.7],
    ["USDC", 0.3],
  ],
  bitcoin: [["BTC", 1]],
  ton: [
    ["TON", 0.75],
    ["USDC", 0.25],
  ],
  sui: [
    ["SUI", 0.8],
    ["USDC", 0.2],
  ],
  cosmos: [["ATOM", 1]],
};
/** Prices in cents. */
const PRICE: Record<string, number> = {
  ...{ ETH: 341280, USDC: 100, BNB: 61000, ARB: 82, OP: 195 },
  ...{ SOL: 21435, BTC: 9742000, TON: 612, SUI: 431, ATOM: 785 },
};
const RESERVE: Record<string, number> = {
  ...{ ETH: 0.002, SOL: 0.01, BTC: 0.0001 },
  ...{ TON: 0.1, SUI: 0.05, ATOM: 0.01 },
};
const DECIMALS: Record<string, number> = { ETH: 8, BTC: 8 };
/** The share of wallets with their own deposit address on an exchange (Binance is read from the address list). */
const ADDR_SHARE: Record<string, number> = { bybit: 70, kucoin: 55, gate: 50, mexc: 40, okx: 60 };
/** The assets an exchange account pays out in the reference. */
const PAID = new Set(["ETH", "USDC", "SOL", "BTC", "TON", "SUI", "ARB", "OP"]);

export interface DemoWallet {
  id: string;
  chain: string;
  label: string;
  /** The value of the wallet in cents. */
  usd: number;
}

export interface DemoToken {
  sym: string;
  balance: number;
  dec: number;
}

const floor6 = (x: number) => Math.floor(x * 1e6 + 1e-9) / 1e6;
const toNumber = (amount: { raw: string; decimals: number }) =>
  Number(amount.raw) / 10 ** amount.decimals;

function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export const decimalsOf = (sym: string) => DECIMALS[sym] ?? 6;
export const reserveOf = (sym: string) => RESERVE[sym] ?? 0;

function listed(kind: "normal" | "many" | "long"): DemoWallet[] {
  return demoWallets(kind).map((w) => ({
    id: w.id,
    chain: w.chain,
    label: w.label,
    usd: w.usd ? Number(w.usd.raw) : 0,
  }));
}

/** The wallets of the reference list. */
export function demoTransferWallets(): DemoWallet[] {
  return listed("normal");
}

/** The wallets of the reference profiles (prototype txdata.js `T.profileWallets`): one per network of the
 * profile, named `<profile>:<network>`, the value of the profile split evenly. */
function profileWallets(): DemoWallet[] {
  return [...demoProfiles("normal"), ...demoProfiles("many")].flatMap((profile) => {
    const share = Math.round(Number(profile.usd?.raw ?? 0) / Math.max(1, profile.chains.length));
    return profile.chains.map((chain) => ({
      id: `${profile.id}:${chain}`,
      chain,
      label: `${profile.name} · ${CHAIN_LABEL[chain as keyof typeof CHAIN_LABEL] ?? chain}`,
      usd: share,
    }));
  });
}

let byId: Map<string, DemoWallet> | null = null;

/** A wallet of any reference list (the 14, the 1 200 of `many`, the 3 of `long`, the wallets of the profiles) by
 * its id. */
export function demoWalletById(id: string): DemoWallet | undefined {
  byId ??= new Map(
    [...listed("normal"), ...listed("many"), ...listed("long"), ...profileWallets()].map(
      (wallet) => [wallet.id, wallet],
    ),
  );
  return byId.get(id);
}

let binanceLabels: Set<string> | null = null;

/** Whether the wallet has its own deposit address on the exchange. */
export function hasAddress(wallet: DemoWallet, exchange: string): boolean {
  if (exchange === "binance") {
    binanceLabels ??= new Set(
      [...demoAddresses("normal").rows, ...demoAddresses("many").rows]
        .filter((row) => row.address !== null)
        .map((row) => row.wallet),
    );
    return binanceLabels.has(wallet.label);
  }
  const share = ADDR_SHARE[exchange];
  return share === undefined ? false : hash(wallet.id + exchange) % 100 < share;
}

/** What a wallet holds, the biggest first. */
export function walletTokens(wallet: DemoWallet): DemoToken[] {
  if (wallet.id === "w0") {
    return demoWalletPanel().tokens.map((token) => ({
      sym: token.asset,
      balance: toNumber(token.amount),
      dec: decimalsOf(token.asset),
    }));
  }
  return (MIX[wallet.chain] ?? []).map(([sym, share]) => ({
    sym,
    balance: floor6((wallet.usd * share) / (PRICE[sym] ?? 1)),
    dec: decimalsOf(sym),
  }));
}

export function walletBalance(wallet: DemoWallet, sym: string): number {
  return walletTokens(wallet).find((token) => token.sym === sym)?.balance ?? 0;
}

/** The tokens the wallets hold, by their value together. */
export function commonTokens(wallets: DemoWallet[]): DemoToken[] {
  const seen = new Map<string, DemoToken & { total: number }>();
  for (const wallet of wallets) {
    for (const token of walletTokens(wallet)) {
      const entry = seen.get(token.sym) ?? { ...token, balance: 0, total: 0 };
      entry.total += token.balance * (PRICE[token.sym] ?? 0);
      seen.set(token.sym, entry);
    }
  }
  return [...seen.values()].sort((a, b) => b.total - a.total);
}

/** The accounts of an exchange: those of the reference card for Binance, one main account elsewhere. */
export function transferAccounts(exchange: string) {
  const accounts = demoAccounts("normal");
  const usd = (cents: { raw: string } | null) => (cents ? Number(cents.raw) : 0);
  if (exchange === "binance") return accounts.map((a) => ({ ...a, cents: usd(a.usd) }));
  const row = demoExchanges().find((candidate) => candidate.exchange === exchange);
  const main = accounts[0];
  return main ? [{ ...main, id: "main", cents: usd(row?.usd ?? null) }] : [];
}

/** What an exchange account can pay out: the free balances of the reference scaled to the account. */
export function accountTokens(exchange: string, accountId: string): DemoToken[] {
  const accounts = transferAccounts(exchange);
  const account = accounts.find((candidate) => candidate.id === accountId) ?? accounts[0];
  const binance = demoExchanges().find((row) => row.exchange === "binance");
  const k = (account?.cents ?? 0) / Number(binance?.usd?.raw ?? 1);
  return demoBalances("normal")
    .filter((row) => PRICE[row.asset] !== undefined && PAID.has(row.asset))
    .map((row) => ({
      sym: row.asset,
      balance: floor6(toNumber(row.free) * k),
      dec: decimalsOf(row.asset),
    }));
}
