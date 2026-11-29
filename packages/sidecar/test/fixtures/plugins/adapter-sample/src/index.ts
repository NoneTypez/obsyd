// A fictional exchange adapter (E09, E09b): the key check reads one path and answers the rights the exchange
// reports; the balances read another and turn the exchange's own names into the SDK's exact amounts.
import type { AdapterBalance, AdapterContext, KeyRights } from "@obsyd/plugin-sdk";

async function checkKey(ctx: AdapterContext): Promise<KeyRights> {
  const reply = await ctx.exchange.request({
    method: "GET",
    path: "/api/v1/key",
    query: [["scope", "spot"]],
  });
  if (reply.status !== 200) throw new Error(`the exchange answered ${reply.status}`);
  const rights = JSON.parse(reply.body) as { read?: unknown; spot?: unknown; withdraw?: unknown };
  const right = (value: unknown) => (typeof value === "boolean" ? value : null);
  return { read: rights.read === true, spot: right(rights.spot), withdraw: right(rights.withdraw) };
}

interface Coin {
  coin?: unknown;
  available?: unknown;
  frozen?: unknown;
}

async function balances(ctx: AdapterContext): Promise<AdapterBalance[]> {
  const reply = await ctx.exchange.request({ method: "GET", path: "/api/v1/balances" });
  if (reply.status !== 200) throw new Error(`the exchange answered ${reply.status}`);
  const coins = (JSON.parse(reply.body) as { balances?: Coin[] }).balances ?? [];
  return coins.map((coin) => ({
    asset: String(coin.coin).toUpperCase(),
    free: String(coin.available),
    locked: String(coin.frozen),
  }));
}

export default async function run(ctx: AdapterContext): Promise<KeyRights | AdapterBalance[]> {
  return ctx.operation === "balances" ? balances(ctx) : checkKey(ctx);
}
