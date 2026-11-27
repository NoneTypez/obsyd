// The sample plugin of PL01 (ADR 0080): TypeScript that Node 26 runs as is, a type import from the SDK
// (erased, so the SDK is not needed at run time) and an import of its own file.
import type { PluginContext } from "@obsyd/plugin-sdk";
import { verdict } from "./steps.ts";

export default async function run(ctx: PluginContext): Promise<void> {
  const reply = await ctx.http.fetch({ url: "https://api.example.org/eligible" });
  await ctx.log.step("check", verdict(reply));
}
