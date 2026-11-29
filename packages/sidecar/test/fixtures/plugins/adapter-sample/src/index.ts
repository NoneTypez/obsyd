// A fictional exchange adapter (E09): its key check reads one path and answers the rights the exchange reports.
// `ask=other` in the query of the request makes it ask a path its manifest does not list (a test of the refusal).
import type { AdapterContext, KeyRights } from "@obsyd/plugin-sdk";

export default async function run(ctx: AdapterContext): Promise<KeyRights> {
  if (ctx.operation !== "checkKey") throw new Error("only the key check");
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
