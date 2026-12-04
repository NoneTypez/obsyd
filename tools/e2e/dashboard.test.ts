import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The dashboard (B03, B04) in a real browser, on the stub build: no page scroll and no sideways scroll of the grid
// or a tile in any reference state at the smallest window; the network menu by keyboard; the chart's tip under the
// pointer; «Open» of a To Do task leads to the project's progress.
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

async function dashboard(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=dashboard&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

/** Whether the page has a scroll bar either way, or the grid or a tile scrolls sideways. */
const overflows = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const pageScrolls =
      root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
    const boxes = [...document.querySelectorAll("[data-widget], [data-widget] > div")];
    const grid = document.querySelector("[data-widget]")?.parentElement;
    const sideways = [...boxes, ...(grid ? [grid] : [])].some(
      (box) => box.scrollWidth > box.clientWidth + 1,
    );
    return pageScrolls || sideways;
  });

describe("the dashboard in Chrome (B03, B04)", () => {
  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    "state=many",
    "state=long",
    "state=nohistory",
    "state=todo",
    "state=futures",
    "state=normal&overlay=network-menu",
    "state=normal&overlay=balance-info",
    "state=normal&overlay=chart-tip",
  ])(
    "has no page scroll and no sideways scroll at 1200×800: %s",
    async (query) => {
      const page = await dashboard(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("chooses a network from the keyboard", async () => {
    const page = await dashboard("state=normal");
    const balance = page.getByRole("region", { name: "Total balance" });
    await balance.getByRole("button", { name: /All networks/ }).focus();
    await page.keyboard.press("Enter");
    const btc = page.getByRole("menuitemradio", { name: "BTC" });
    await btc.waitFor();
    await btc.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => balance.getByRole("button", { name: /BTC/ }).count()).toBe(1);
    await page.close();
  }, 60_000);

  it("shows the date and the exact value of the point under the pointer", async () => {
    const page = await dashboard("state=normal");
    const chart = page.getByRole("img", { name: /^Value change chart/ });
    const box = await chart.boundingBox();
    if (!box) throw new Error("the chart is drawn");
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await expect.poll(() => chart.locator("b").count()).toBe(1);
    expect(await chart.locator("b").textContent()).toMatch(/^\$\d{3},\d{3}(\.\d{2})?$/);
    await page.close();
  }, 60_000);

  it("opens the project's progress from a To Do task", async () => {
    const page = await dashboard("state=todo");
    await page.getByRole("button", { name: "Open: Daily check-in" }).click();
    await page.waitForURL(/#\/projects\/helix\/progress$/);
    // The card stands on the project (an unknown one goes back to the list, which the URL alone may miss).
    await page.getByRole("heading", { name: "Helix Lend" }).waitFor();
    expect(page.url()).toMatch(/#\/projects\/helix\/progress$/);
    await page.close();
  }, 60_000);
});
