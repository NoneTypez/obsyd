// The waiter plugin of PL02: it logs that it waits, then waits for `ctx.signal`; a call after the abort is refused.
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  await ctx.log.step("wait", "ok");
  await new Promise<void>((resolve) => {
    if (ctx.signal.aborted) resolve();
    else ctx.signal.addEventListener("abort", () => resolve(), { once: true });
  });
  await ctx.log.step("wait", "skipped");
}
