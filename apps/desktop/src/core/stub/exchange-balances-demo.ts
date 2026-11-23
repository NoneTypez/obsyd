import type { BalanceRow } from "../exchanges-service";
import { seededRandom as rng } from "./fixtures";

// The balances of the reference exchange card (prototype data.js `exBalances`): eleven assets whose values add up to
// the Binance total (USDC is the remainder), and 24 more of the seeded generator in the `many` state. Values in cents.
const BINANCE_TOTAL = 6240000;

interface Demo {
  sym: string;
  free: number;
  locked: number;
  cents: number;
}

const OTHERS: readonly Demo[] = [
  { sym: "ETH", free: 3.2, locked: 0.5, cents: 341280 },
  { sym: "BTC", free: 0.0841, locked: 0, cents: 9742000 },
  { sym: "SOL", free: 40.5, locked: 0, cents: 21435 },
  { sym: "TON", free: 1200, locked: 0, cents: 612 },
  { sym: "SUI", free: 640, locked: 0, cents: 431 },
  { sym: "ARB", free: 4120.2, locked: 0, cents: 82 },
  { sym: "OP", free: 1840, locked: 0, cents: 195 },
  { sym: "TIA", free: 612.4, locked: 0, cents: 512 },
  { sym: "JUP", free: 5000, locked: 0, cents: 86 },
  { sym: "PYTH", free: 15400, locked: 0, cents: 31 },
];

const MORE = [
  "TIA",
  "JUP",
  "PYTH",
  "BLUR",
  "ENA",
  "WLD",
  "LDO",
  "STRK",
  "ZK",
  "LINEA",
  "BASE",
  "INJ",
  "SEI",
  "APT",
  "NEAR",
  "FET",
  "RNDR",
  "GRT",
  "IMX",
  "MKR",
  "SNX",
  "CRV",
  "AAVE",
  "UNI",
];

const usdOf = (d: Demo) => Math.round((d.free + d.locked) * d.cents);

/** The prototype's string hash (data.js `hash`). */
function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

/** A float of the prototype as exact digits and a scale, the way the core sends amounts. */
function exact(value: number) {
  const [whole, fraction = ""] = String(value).split(".");
  return { raw: BigInt(`${whole}${fraction}`).toString(), decimals: fraction.length };
}

function row(d: Demo): BalanceRow {
  return {
    asset: d.sym,
    free: exact(d.free),
    locked: exact(d.locked),
    price: { raw: String(d.cents), decimals: 2 },
    usd: { raw: String(usdOf(d)), decimals: 2 },
  };
}

function normal(): Demo[] {
  const usdc = BINANCE_TOTAL - OTHERS.reduce((sum, d) => sum + usdOf(d), 0);
  return [{ sym: "USDC", free: Math.round(usdc) / 100, locked: 0, cents: 100 }, ...OTHERS];
}

function more(): Demo[] {
  return MORE.map((sym) => {
    const r = rng(hash(sym));
    const free = Math.round((50 + r() * 4000) * 100) / 100;
    return { sym, free, locked: 0, cents: Math.round(40 + r() * 900) };
  });
}

/** The reference balances: `normal` (eleven assets) or `many` (35, three symbols twice as the prototype has them). */
export function demoBalances(kind: "normal" | "many"): BalanceRow[] {
  const list = kind === "many" ? [...normal(), ...more()] : normal();
  return list.map(row);
}
