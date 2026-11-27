// The Example Drop (PL06 control example), written from SPEC.md by docs/PLUGINS.md: two steps per target.
import type { PluginCallError, PluginContext } from "@obsyd/plugin-sdk";
import { CLAIM_CALL, DROP, eligibilityUrl, isEligible } from "./drop.ts";

function refusalOf(error: unknown): PluginCallError["code"] | null {
  const code = (error as Partial<PluginCallError> | null)?.code;
  return typeof code === "string" ? code : null;
}

/** Step 1: true or false from the site, or null when it did not answer. */
async function eligibility(ctx: PluginContext, address: string): Promise<boolean | null> {
  try {
    const reply = await ctx.http.fetch({ url: eligibilityUrl(address) });
    return reply.status === 200 ? isEligible(reply) : null;
  } catch (error) {
    const code = refusalOf(error);
    if (code === "network" || code === "proxy") return null;
    throw error;
  }
}

/** Step 2: a refused signature fails the target (SPEC.md, section 2). */
async function claim(ctx: PluginContext): Promise<void> {
  try {
    await ctx.sign.evm({ chainId: DROP.chainId, to: DROP.contract, data: CLAIM_CALL });
  } catch (error) {
    await ctx.log.step("claim", "failed");
    throw error;
  }
  await ctx.log.step("claim", "ok");
}

export default async function run(ctx: PluginContext): Promise<void> {
  const wallet = ctx.target.wallets.find((candidate) => candidate.network === "evm");
  if (wallet === undefined) {
    await ctx.log.step("eligibility", "skipped");
    await ctx.log.step("claim", "skipped");
    return;
  }
  const eligible = await eligibility(ctx, wallet.address);
  await ctx.log.step("eligibility", eligible === null ? "failed" : "ok");
  if (eligible === true) await claim(ctx);
  else await ctx.log.step("claim", "skipped");
}
