// The bad-step plugin of PL02: `claim` is not a step of its manifest, so the host refuses the line.
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  await ctx.log.step("claim", "ok");
}
