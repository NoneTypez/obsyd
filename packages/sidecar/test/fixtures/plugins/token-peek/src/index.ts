// A plugin that tries to see the token of its target's Discord account (PL07): it sends a request with `auth`, then
// one with an `Authorization` of its own, and prints the reply, the refusal and its accounts. None of it may hold the
// token: the host puts it into the request and nowhere else.
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  const reply = await ctx.http.fetch({
    url: "https://api.example.org/api/users/@me",
    auth: { account: "discord" },
  });
  console.log(JSON.stringify(reply));
  try {
    await ctx.http.fetch({
      url: "https://api.example.org/again",
      headers: { Authorization: "Bearer mine" },
      auth: { account: "discord" },
    });
  } catch (error) {
    console.log(`refused ${(error as { code?: string }).code}`);
  }
  console.log(JSON.stringify(await ctx.account.list()));
  await ctx.log.step("check", "ok");
}
