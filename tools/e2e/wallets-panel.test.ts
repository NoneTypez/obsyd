import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The wallet panel (W02) in a real browser, on the stub build: it opens from the label of a row, Escape closes it
// and gives the focus back to that label, and no reference state of the panel scrolls the page or sideways.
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

const LABEL = "Farm 014 · EVM";
// Radix gives the focus back in a timeout after the panel is gone: wait for it rather than read it at once.
const focusReturns = (page: Page) =>
  page.waitForFunction((label) => document.activeElement?.textContent === label, LABEL, {
    timeout: 5_000,
  });

describe("the wallet panel in Chrome (W02)", () => {
  it("opens from a click on the label and gives the focus back to it on Escape", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: LABEL }).click();
    const panel = page.getByRole("dialog", { name: LABEL });
    await panel.getByRole("table").waitFor();
    expect(await panel.getByRole("row").count()).toBe(5);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    await focusReturns(page);
    await page.close();
  }, 60_000);

  it("opens from the keyboard and shows the history in its tab", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: LABEL }).focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name: LABEL });
    await panel.getByRole("tab", { name: "History" }).click();
    await panel.getByRole("cell", { name: "Failed" }).waitFor();
    expect(await panel.getByRole("row").count()).toBe(7);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    await focusReturns(page);
    await page.close();
  }, 60_000);

  it.each([
    "state=normal&overlay=wallet-panel",
    "state=normal&overlay=wallet-panel&tab=history",
    "state=normal&overlay=wallet-panel-loading",
    "state=normal&overlay=wallet-panel-error",
    "state=normal&overlay=wallet-panel-empty",
  ])(
    "has a 520 px panel, no page scroll and no sideways scroll at 1200×800: %s",
    async (query) => {
      const page = await wallets(query, { width: 1200, height: 800 });
      const panel = page.getByRole("dialog");
      // The panel slides in; under a loaded full run it can still be a fraction of a pixel short.
      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.getAnimations() ?? []).every(
          (animation) => animation.playState === "finished",
        ),
      );
      const box = await panel.boundingBox();
      expect([box?.x, box?.width, box?.height]).toEqual([680, 520, 800]);
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const inside = [...(dialog?.querySelectorAll("*") ?? [])].some(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
        );
        return [
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
          inside,
        ];
      });
      expect(scrolls).toEqual([false, false]);
      await page.close();
    },
    60_000,
  );
});
