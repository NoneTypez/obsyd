import type {
  OrderRequest,
  SalePreview,
  SaleReport,
  SaleRequest,
  SaleStatus,
  SpotRow,
  SpotService,
} from "../spot-service";
import type { ScreenSelection } from "./dev-params";
import { demoPreview, demoSaleItems, demoSpot } from "./exchange-spot-demo";

type Exact = { raw: bigint; decimals: number };

/** Plain decimal text as digits and a scale; `null` for anything else. */
function exact(text: string): Exact | null {
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const [whole = "0", fraction = ""] = text.split(".");
  return { raw: BigInt(`${whole}${fraction}`), decimals: fraction.length };
}

const times = (a: Exact, b: Exact): Exact => ({
  raw: a.raw * b.raw,
  decimals: a.decimals + b.decimals,
});
const amount = (value: Exact) => ({ raw: value.raw.toString(), decimals: value.decimals });
const scaled = (value: Exact, to: number) => value.raw * 10n ** BigInt(to - value.decimals);

function priceOf(rows: SpotRow[], asset: string): Exact {
  const price = rows.find((row) => row.asset === asset)?.price;
  return price ? { raw: BigInt(price.raw), decimals: price.decimals } : { raw: 0n, decimals: 0 };
}

/** The estimate of the stub: the limit price or the reference price, 0.1 % fee, the reference amount free. */
function quoteOf(rows: SpotRow[], request: OrderRequest) {
  const qty = exact(request.amount);
  const limit = request.kind === "limit" ? exact(request.price ?? "") : priceOf(rows, request.base);
  if (!qty || !limit || qty.raw === 0n) return Promise.reject("BadAmount");
  const total = times(qty, limit);
  const fee = times(total, { raw: 1n, decimals: 3 });
  const free = rows.find((row) => row.asset === request.base)?.amount ?? { raw: "0", decimals: 0 };
  const held = { raw: BigInt(free.raw), decimals: free.decimals };
  const usdt = { raw: 2000n, decimals: 0 };
  const [given, needed] = request.side === "sell" ? [held, qty] : [usdt, total];
  const scale = Math.max(given.decimals, needed.decimals);
  return Promise.resolve({
    total: amount(total),
    fee: amount(fee),
    available: amount(given),
    availableAsset: request.side === "sell" ? request.base : "USDT",
    enough: scaled(needed, scale) <= scaled(given, scale),
    belowMin: false,
  });
}

function previewOf(request: SaleRequest): SalePreview {
  const items = demoSaleItems();
  const chosen = request.items.map((item) => {
    const demo = items.find((d) => d.asset === item.asset);
    if (
      demo &&
      item.mode === demo.mode &&
      (item.mode === "all" || String(demo.quantity) === item.quantity)
    ) {
      return demo;
    }
    const row = demoSpot().find((r) => r.asset === item.asset);
    const total = row ? Number(row.amount.raw) / 10 ** row.amount.decimals : 0;
    const quantity = item.mode === "part" ? Number(item.quantity ?? 0) : total;
    const centsEach = Number(row?.price?.raw ?? 0);
    const gross = Math.round(quantity * centsEach);
    const base = { asset: item.asset, mode: item.mode, quantity, accounts: row?.accounts ?? 0 };
    return { ...base, cents: centsEach, gross, fee: Math.round(gross * 0.001) };
  });
  return demoPreview(chosen);
}

type Listener = (asset: string, status: SaleStatus) => void;

/** The spot tab in the browser: the reference rows in the state of the tab; orders and sales succeed. */
export function createStubSpot(selection: ScreenSelection): SpotService {
  const listeners = new Set<Listener>();
  const state = selection.extra.tab === "spot" ? selection.state : "normal";
  const rows = state === "empty" ? [] : demoSpot();
  const run = (assets: string[]): Promise<SaleReport> => {
    for (const asset of assets) for (const listener of listeners) listener(asset, "sold");
    const report = assets.map((asset) => ({
      asset,
      status: "sold" as const,
      proceeds: { raw: "0", decimals: 0 },
    }));
    return Promise.resolve({ rows: report, failedOrders: 0, stopped: false });
  };
  return {
    assets: () => {
      if (state === "loading") return new Promise(() => undefined);
      if (state === "error") return Promise.reject("Storage");
      return Promise.resolve([...rows]);
    },
    quote: (request) => quoteOf(rows, request),
    place: (request) => Promise.resolve({ filled: request.kind === "market" }),
    preview: (request) => Promise.resolve(previewOf(request)),
    sell: (request, typed) => {
      const preview = previewOf(request);
      if (typed !== preview.orders) return Promise.reject("TypedMismatch");
      return run(preview.rows.map((row) => row.asset));
    },
    retry: () => Promise.reject("NothingToSell"),
    stop: () => Promise.resolve(),
    onProgress: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
