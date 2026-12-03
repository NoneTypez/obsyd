import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

// The prototype's own `chart()` (prototype/screens/dashboard.js), cut out of its module and run as is with plain
// stand-ins for its helpers: our geometry is compared with what it draws, never copied from it.

const SOURCE = readFileSync(
  join(
    import.meta.dirname,
    "..",
    "..",
    "..",
    "..",
    "..",
    "..",
    "prototype",
    "screens",
    "dashboard.js",
  ),
  "utf8",
);

const CHART = /(function chart\(S, tipIndex\) \{[\s\S]*?\n {2}\})\n/.exec(SOURCE)?.[1] ?? "";

export interface PrototypeChart {
  line: string;
  ticks: { top: number; text: string }[];
}

/** Draws a series with the prototype's function and reads the line and the tick labels back. */
export function prototypeChart(values: number[]): PrototypeChart {
  if (!CHART) throw new Error("chart() not found in the prototype");
  const usd = (cents: number, options: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
      ...options,
    }).format(cents / 100);
  const context = {
    f: { usd },
    t: () => "",
    esc: (s: string) => s,
    O: { lang: "en" },
    html: "",
    S: { values, stepMs: 86400000, endIso: "2026-11-13T21:42:00Z" },
  };
  runInNewContext(`${CHART}; html = chart(S);`, context);
  const line = /class="chart__line" d="([^"]+)"/.exec(context.html)?.[1] ?? "";
  const ticks = [...context.html.matchAll(/chart__y" style="--top:([\d.]+)">([^<]+)</g)].map(
    (m) => ({
      top: Number(m[1]),
      text: m[2] ?? "",
    }),
  );
  return { line, ticks };
}
