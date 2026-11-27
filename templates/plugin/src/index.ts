// An OBSYD plugin. The rules are in docs/PLUGINS.md of the OBSYD repository; the order is in SPEC.md.
// OBSYD runs the default function once per target (a profile or a wallet of the pool), each time in a process
// of its own. Everything outside this file's memory goes through `ctx`; the host checks every call.
//
// Before you install: `pnpm plugin:check <this folder>` must print `ok`.
import type { PluginCallError, PluginContext, StepResult, TargetWallet } from "@obsyd/plugin-sdk";

/** The target's EVM wallet: every EVM network shares it. */
function evmWallet(ctx: PluginContext): TargetWallet | undefined {
  return ctx.target.wallets.find((wallet) => wallet.network === "evm");
}

/** A refused `ctx` call carries one of the SDK's codes (`RefusalCode`); anything else is a bug. */
function refusalOf(error: unknown): PluginCallError["code"] | null {
  const code = (error as Partial<PluginCallError> | null)?.code;
  return typeof code === "string" ? code : null;
}

/**
 * One step of SPEC.md. Return how it ended for this target; throw to fail the whole target.
 * Replace the body with the work of the step: `ctx.http`, `ctx.chain`, `ctx.sign`, … (each needs its request
 * in manifest.json).
 */
async function firstStep(ctx: PluginContext): Promise<StepResult> {
  return evmWallet(ctx) === undefined ? "skipped" : "ok";
}

export default async function run(ctx: PluginContext): Promise<void> {
  try {
    await ctx.log.step("first_step", await firstStep(ctx));
  } catch (error) {
    // `stopped` and `limit` end the run: stop at once. Other refusals fail this step only.
    const code = refusalOf(error);
    if (code === null || code === "stopped" || code === "limit") throw error;
    await ctx.log.step("first_step", "failed");
  }
}
