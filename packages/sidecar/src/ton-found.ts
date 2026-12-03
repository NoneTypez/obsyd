// What a jetton is (N09, ADR 0098): toncenter's `jetton/masters` answers for many masters in one request, and its
// `metadata` carries each indexed master's symbol and decimals (TEP-64). A master the API does not know reads as
// nothing; the core then keeps the decimals of its history or 9.
import { fromNetwork, params, url } from "./evm-data.ts";
import type { Handler } from "./rpc.ts";
import { type Ask, query, raws, tonAsk } from "./ton-data.ts";

const MAX_MASTERS = 50;

type Meta = { symbol: string | null; decimals: number | null };

function metaOf(metadata: Record<string, unknown>, master: string): Meta {
  const entry = Object.entries(metadata).find(([address]) => address.toLowerCase() === master);
  const infos = entry ? params(entry[1]).token_info : undefined;
  const info = Array.isArray(infos)
    ? infos.map(params).find((item) => item.type === "jetton_masters")
    : undefined;
  if (!info) return { symbol: null, decimals: null };
  const text = params(info.extra ?? {}).decimals;
  const decimals = typeof text === "string" && /^\d{1,2}$/.test(text) ? Number(text) : null;
  const symbol = typeof info.symbol === "string" && info.symbol !== "" ? info.symbol : null;
  return { symbol, decimals };
}

async function jettonMeta(ask: Ask, apiUrl: string, masters: string[]) {
  const asked = masters.map((m): [string, string] => ["address", m]);
  const answer = await ask(
    query(apiUrl, "jetton/masters", [...asked, ["limit", String(masters.length)]]),
  );
  const metadata = params(answer.metadata ?? {});
  return { masters: masters.map((master) => metaOf(metadata, master)) };
}

export function tonFoundHandlers(): Record<string, Handler> {
  const ask = tonAsk();
  return {
    "ton.jettonMeta": async (raw) => {
      const p = params(raw);
      const apiUrl = url(p.apiUrl);
      const masters = raws(p.masters, 1, MAX_MASTERS);
      return fromNetwork(() => jettonMeta(ask, apiUrl, masters));
    },
  };
}
