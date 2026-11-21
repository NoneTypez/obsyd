import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// «Add EVM network» (W06) in a real browser, on the stub build: the toolbar opens it, the keyboard fills it and
// Enter sends it, the stub core confirms; no reference state scrolls the page or sideways at the smallest window.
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

describe("own EVM networks in Chrome (W06)", () => {
  it("adds a network from the toolbar with the keyboard", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: "Add EVM network" }).click();
    const dialog = page.getByRole("dialog", { name: "Add EVM network" });
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.tagName))
      .toBe("INPUT");
    for (const text of ["Fictional Local", "31337", "http://127.0.0.1:8545", "FICT"]) {
      await page.keyboard.type(text);
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await dialog.getByText("Connected. The chain ID matches.").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.close();
  }, 60_000);

  it.each(["evm-add", "evm-add-error", "evm-add-ok"])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (overlay) => {
      const page = await wallets(`state=normal&overlay=${overlay}`, { width: 1200, height: 800 });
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
        // A long RPC address scrolls inside its own field, as the reference cuts it.
        const inside = [...(dialog?.querySelectorAll(":not(input)") ?? [])].some(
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
