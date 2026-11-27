// The echo plugin of PL02: one page through `ctx.http`, then one step. A refused call fails the target with its
// code; the accounts and the target come back in the step name only through the host's own checks.
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  const accounts = await ctx.account.list();
  const reply = await ctx.http.fetch({
    url: `https://api.example.org/check?wallets=${ctx.target.wallets.length}&accounts=${accounts.length}`,
  });
  console.log(`status ${reply.status}`);
  await ctx.log.step("check", reply.status === 200 ? "ok" : "failed");
}
