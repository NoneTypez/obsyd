import type { AssetQuote, ChartPeriod, ChartPoint, PortfolioChart } from "../portfolio-service";
import { seededRandom as rng } from "./fixtures";

// The dashboard series and quotes of the reference, built the way prototype/data.js builds them (its seeded
// generator, ported here; `portfolio-demo.test.ts` runs the prototype and compares). Money is exact cents. Times
// carry no zone, so they read as local time and show 21:42 on any machine, as the reference shows them.

const NOW = Date.parse("2026-11-13T21:42:00Z");
const STALE = Date.parse("2026-11-13T20:58:00Z");
const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"] as const;
const NET_TOTAL: Record<string, number> = {
  evm: 9420000,
  bitcoin: 4210000,
  solana: 2640000,
  cosmos: 760000,
  ton: 690000,
  sui: 712640,
};
const TOTAL = 18432640;
const GRID: Record<ChartPeriod, { n: number; pct: number; step: number }> = {
  "24h": { n: 24, pct: 0.009, step: 3600000 },
  "7d": { n: 28, pct: 0.024, step: 21600000 },
  "30d": { n: 30, pct: 0.0726, step: 86400000 },
  "90d": { n: 45, pct: 0.18, step: 172800000 },
};

export const PERIODS: ChartPeriod[] = ["24h", "7d", "30d", "90d"];
/** `null` is every network together; the others are the families of the reference menu. */
export const SERIES_NETWORKS: (string | null)[] = [null, ...NETWORKS];

/** How the dashboard is filled: the reference states that change its data. */
export type PortfolioState = "normal" | "nohistory" | "offline" | "many";

function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

/** The prototype's `series()`: values in cents that end at the current total. */
function seriesCents(network: string, period: ChartPeriod): number[] {
  const p = GRID[period];
  const end = network === "all" ? TOTAL : (NET_TOTAL[network] ?? 0);
  const r = rng(hash(network + period));
  const spread = network === "all" ? 1 : 0.7 + (hash(network) % 7) / 10;
  const start = end / (1 + p.pct * spread);
  const out: number[] = [];
  for (let i = 0; i < p.n; i++) {
    const f = i / (p.n - 1);
    const curve = start + (end - start) * (f * f * 0.45 + f * 0.55);
    const wob = (r() - 0.5) * (end - start) * 0.22 * Math.sin(Math.PI * Math.min(1, f * 1.1));
    out.push(Math.round(i === p.n - 1 ? end : curve + wob));
  }
  return out;
}

const local = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "");
const cents = (value: number) => ({ raw: String(value), decimals: 2 });

export function demoChart(
  network: string | null,
  period: ChartPeriod,
  state: PortfolioState,
): PortfolioChart {
  const family = network ?? "all";
  if (family !== "all" && !(family in NET_TOTAL)) return { points: [], latest: null };
  if (state === "nohistory") {
    // One snapshot so far: the total is known, there is nothing to draw (B03).
    const total = family === "all" ? TOTAL : (NET_TOTAL[family] ?? 0);
    return { points: [], latest: { ts: local(NOW), usd: cents(total) } };
  }
  const end = state === "offline" ? STALE : NOW;
  const values = seriesCents(family, period);
  const points: ChartPoint[] = values.map((value, i) => ({
    ts: local(end - (values.length - 1 - i) * GRID[period].step),
    usd: cents(value),
  }));
  return { points, latest: points.at(-1) ?? null };
}

const FIXED: [string, number, number][] = [
  ["ETH", 341280, 0.012],
  ["BTC", 9742000, 0.004],
  ["SOL", 21435, -0.008],
  ["TON", 612, 0.021],
  ["SUI", 431, 0.041],
  ["ATOM", 785, -0.019],
  ["USDC", 100, 0],
];
const MORE = [
  "ARB",
  "OP",
  "BASE",
  "LINEA",
  "ZK",
  "STRK",
  "TIA",
  "JUP",
  "PYTH",
  "BLUR",
  "ENA",
  "WLD",
  "LDO",
];

function more(): [string, number, number][] {
  return MORE.map((symbol) => {
    const r = rng(hash(symbol));
    return [symbol, Math.round(40 + r() * 900), (r() - 0.5) * 0.1];
  });
}

/** The quotes tile of the reference: seven assets, twenty in `many` (the core lists at most eight, Q63). */
export function demoQuotes(state: PortfolioState): AssetQuote[] {
  if (state === "nohistory") return [];
  const list = state === "many" ? [...FIXED, ...more()] : FIXED;
  const fetchedAt = local(state === "offline" ? STALE : NOW);
  return list.map(([asset, price, change]) => ({
    asset,
    price: cents(price),
    change24hBp: Math.round(change * 10000),
    fetchedAt,
  }));
}
