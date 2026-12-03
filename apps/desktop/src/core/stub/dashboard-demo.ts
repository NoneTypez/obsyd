import type { DashboardOverview } from "../dashboard-service";
import type { WalletRow } from "../wallets-service";
import { demoStats, demoTodo } from "./dashboard-tiles-demo";
import { seededRandom as rng } from "./fixtures";

// The dashboard's wallets of the reference, built the way prototype/data.js builds them (`topWallets`, `portfolio`;
// `dashboard-demo.test.ts` runs the prototype and compares). The prototype draws shortened addresses; each becomes
// the ends of a whole fictional one, so the screen shortens it back to the same text.

type Demo = [name: string, chain: string, cents: number, addr: string];

const FIXED: Demo[] = [
  ["Farm 014", "evm", 1428000, "0x7a3e…f21c"],
  ["Farm 007", "solana", 984500, "7xKq…9vRt"],
  ["Cold storage", "bitcoin", 812000, "bc1q…8m2k"],
  ["Farm 022", "evm", 690500, "0x1c90…a804"],
  ["Farm 031", "ton", 473000, "UQBx…gI9k"],
  ["Farm 009", "evm", 421800, "0x93bd…4e2a"],
  ["Farm 040", "sui", 318200, "0x5a1d…b6c5"],
  ["Farm 018", "cosmos", 287400, "cosmos…k9xz"],
];
const LONG_NAMES = [
  "Arbitrum One liquidity farming wallet, second batch",
  "Solana validator rewards and staking wallet (do not touch)",
  "Cold storage — bitcoin savings 2024 hardware backup",
  "Farm 022 · Base · airdrop season three eligible wallet",
  "TON wallet used for the community claim campaign",
];
const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
const HEX = "0123456789abcdef";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** Whole lengths of the fictional addresses, by network. */
const LENGTH: Record<string, number> = {
  evm: 42,
  sui: 66,
  bitcoin: 42,
  cosmos: 45,
  ton: 48,
  solana: 44,
};
const TOP = 50;

/** The prototype's `addr()`: it draws from the same generator, so the wallets after it get the same values. */
function addr(chain: string, r: () => number): string {
  const pick = (alphabet: string, n: number) =>
    Array.from({ length: n }, () => alphabet[Math.floor(r() * alphabet.length)]).join("");
  if (chain === "evm" || chain === "sui") return `0x${pick(HEX, 4)}…${pick(HEX, 4)}`;
  if (chain === "bitcoin") return `bc1q${pick(B58, 2).toLowerCase()}…${pick(B58, 3).toLowerCase()}`;
  if (chain === "cosmos") return `cosmos…${pick(B58, 4).toLowerCase()}`;
  if (chain === "ton") return `UQ${pick(B58, 2)}…${pick(B58, 4)}`;
  return `${pick(B58, 4)}…${pick(B58, 4)}`;
}

function many(): Demo[] {
  const r = rng(11);
  const out: Demo[] = [];
  for (let i = 0; i < 140; i++) {
    const chain = NETWORKS[i % 6] ?? "evm";
    const cents = Math.round(1428000 * 0.965 ** i * (0.9 + r() * 0.2));
    out.push([`Farm ${String(i + 1).padStart(3, "0")}`, chain, cents, addr(chain, r)]);
  }
  return out.sort((a, b) => b[2] - a[2]);
}

function whole(short: string, chain: string, n: number): string {
  const [head = "", tail = ""] = short.split("…");
  const alphabet = chain === "evm" || chain === "sui" ? HEX : "q";
  const fill = (LENGTH[chain] ?? 44) - head.length - tail.length;
  const body = Array.from({ length: fill }, (_, i) => alphabet[(n * 7 + i * 3) % alphabet.length]);
  return head + body.join("") + tail;
}

function row([name, chain, cents, short]: Demo, n: number): WalletRow {
  return {
    id: `dash-${n}`,
    chain,
    address: whole(short, chain, n),
    label: name,
    profile: null,
    profileId: null,
    usd: { raw: String(cents), decimals: 2 },
    updatedAt: "2026-11-13T21:42:00",
  };
}

/** How the dashboard is filled: the reference states that change its wallets. */
export type OverviewState = "normal" | "long" | "many" | "empty";

function list(state: OverviewState): Demo[] {
  if (state === "many") return many().slice(0, TOP);
  if (state === "long")
    return FIXED.slice(0, 5).map(([, ...rest], i) => [LONG_NAMES[i] ?? "", ...rest]);
  return state === "empty" ? [] : FIXED;
}

export function demoOverview(state: OverviewState): DashboardOverview {
  const empty = state === "empty";
  return {
    wallets: empty ? 0 : 112,
    unpriced: empty ? 0 : 3,
    top: list(state).map(row),
    setup: { profile: false, keys: !empty, sources: false, backup: false },
    stats: empty
      ? { profiles: 0, networks: 0, exchangeAccounts: 0, runsDone: 0, runsWithErrors: 0 }
      : demoStats(),
    todo: empty ? [] : demoTodo(state === "long" ? "long" : "normal"),
  };
}
