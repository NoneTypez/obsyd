// A plugin that uses the profile's browser (PL03): it signs in on a form page with the target's Twitter account — the
// host types the login and the password — sends the form and plays a video. It also tries to see the password: it
// reads the password field and the whole page and prints them, and asks to type the password into a plain field.
// None of it may hold the password: the host types it into the page and nowhere else.
import type { PluginContext } from "@obsyd/plugin-sdk";

export default async function run(ctx: PluginContext): Promise<void> {
  const page = await ctx.browser.open();
  await page.goto("https://x.com/login");
  await page.fillAccount("#login", "twitter", "login");
  await page.fillAccount("#password", "twitter", "password");
  await page.fill("#name", "Farm 014");
  console.log(`password field [${await page.text("#password")}]`);
  console.log(`form [${await page.text("form")}]`);
  try {
    await page.fillAccount("#plain", "twitter", "password");
  } catch (error) {
    console.log(`refused ${(error as { code?: string }).code}`);
  }
  await page.click("#send");
  await page.waitFor("#result");
  console.log(await page.text("body"));
  await ctx.log.step("form", "ok");
  await page.goto("https://forms.example.org/video");
  await page.play("#clip", 2);
  await ctx.log.step("video", "ok");
  await page.close();
}
