import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoChart, demoQuotes, PERIODS, SERIES_NETWORKS } from "./portfolio-demo";

interface PrototypeSeries {
  values: number[];
  stepMs: number;
  endIso: string;
}
interface PrototypeQuote {
  sym: string;
  cents: number;
  ch: number;
}
interface PrototypeData {
  series: (network: string, period: string) => PrototypeSeries;
  quotes: { normal: PrototypeQuote[]; many: PrototypeQuote[] };
  portfolio: { staleIso: string };
}

// The prototype builds the dashboard series and quotes itself (data.js); the stub must give the very same values.
function prototypeData(): PrototypeData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: PrototypeData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

/** Zone-less local times read the same on any machine, as the reference shows them. */
const local = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "");

describe("the dashboard demo of the reference (D03)", () => {
  const data = prototypeData();

  it("gives every series of the reference: exact cents, one point per step, ending now", () => {
    for (const network of SERIES_NETWORKS) {
      for (const period of PERIODS) {
        const reference = data.series(network ?? "all", period);
        const end = Date.parse(reference.endIso);
        const points = reference.values.map((cents, i, all) => ({
          ts: local(end - (all.length - 1 - i) * reference.stepMs),
          usd: { raw: String(cents), decimals: 2 },
        }));
        const chart = demoChart(network, period, "normal");
        expect(chart.points).toEqual(points);
        expect(chart.latest).toEqual(points.at(-1));
      }
    }
  });

  it("gives the quotes of the reference with the change in basis points", () => {
    const asQuote = (q: PrototypeQuote) => ({
      asset: q.sym,
      price: { raw: String(q.cents), decimals: 2 },
      change24hBp: Math.round(q.ch * 10000),
      fetchedAt: "2026-11-13T21:42:00",
    });
    expect(demoQuotes("normal")).toEqual(data.quotes.normal.map(asQuote));
    expect(demoQuotes("many")).toEqual(data.quotes.many.map(asQuote));
  });

  it("has no points but the total without history, and the saved time offline", () => {
    // The reference keeps the total without history (one snapshot, nothing to draw).
    const now = { ts: "2026-11-13T21:42:00", usd: { raw: "18432640", decimals: 2 } };
    expect(demoChart(null, "24h", "nohistory")).toEqual({ points: [], latest: now });
    expect(demoChart("bitcoin", "7d", "nohistory").latest?.usd.raw).toBe("4210000");
    expect(demoQuotes("nohistory")).toEqual(demoQuotes("normal"));
    const offline = demoChart(null, "7d", "offline");
    const stale = local(Date.parse(data.portfolio.staleIso));
    expect(offline.latest?.ts).toBe(stale);
    expect(offline.points.at(-1)?.ts).toBe(stale);
    expect(demoQuotes("offline").every((q) => q.fetchedAt === stale)).toBe(true);
    expect(demoChart("evm:42161", "24h", "normal")).toEqual({ points: [], latest: null });
  });
});
