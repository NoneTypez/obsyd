import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The wallet generation (W03) in a real browser, on the stub build: the dialog goes from the form to the result,
// and no reference state of it scrolls the page or sideways at the smallest window.
let server: StaticServer;
let browser: Browser;

beforeAll(async () => {
  server = await serveDirectory(STUB_BUILD);
  browser = await chromium.launch({ channel: "chrome", headless: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function wallets(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=wallets&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

describe("the wallet generation in Chrome (W03)", () => {
  it("goes from the form through the preview to the result", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: "Generate wallets" }).first().click();
    const config = page.getByRole("dialog", { name: "Generate wallets" });
    await config.getByRole("checkbox", { name: "SUI" }).waitFor({ state: "attached" });
    await config.getByRole("textbox", { name: "Wallets per network" }).fill("5");
    await config.getByRole("button", { name: "Preview" }).click();
    const preview = page.getByRole("dialog", { name: "Preview" });
    expect(await preview.textContent()).toContain("30 wallets will be created");
    await preview.getByRole("button", { name: "Generate" }).click();
    const done = page.getByRole("dialog", { name: "Wallets created" });
    expect(await done.textContent()).toContain("30 wallets were added to the pool.");
    await done.getByRole("button", { name: "Close" }).click();
    await done.waitFor({ state: "detached" });
    await page.close();
  }, 60_000);

  it.each(["gen-config", "gen-preview", "gen-progress", "gen-done"])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (overlay) => {
      const page = await wallets(`state=normal&overlay=${overlay}`, { width: 1200, height: 800 });
      // The dialog enters with a short scale: measure it once its own animation is over (a loaded machine is slow).
      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.getAnimations() ?? []).every(
          (animation) => animation.playState === "finished",
        ),
      );
      const box = await page.getByRole("dialog").boundingBox();
      expect(box?.width).toBe(560);
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const inside = [...(dialog?.querySelectorAll("*") ?? [])].some(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
        );
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : false;
        return [
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
          inside,
          fits,
        ];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );
});
