import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The balances tab of an exchange card (E04) in a real browser, on the stub build: from the accounts tab to the
// balances with the keyboard, another account, a search, «Refresh balances»; no reference state of the tab scrolls
// the page or sideways at 1200×800.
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

async function open(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

describe("the balances tab in Chrome (E04)", () => {
  it("reaches the balances from the accounts tab with the keyboard", async () => {
    const page = await open("screen=exchange&state=normal&tab=accounts");
    await page.getByRole("tab", { name: "Accounts" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await row(page, "PYTH").waitFor();
    expect(new URL(page.url()).hash).toBe("#/exchanges/binance/balances");
    await page.close();
  }, 60_000);

  it("finds an asset, chooses another account and refreshes", async () => {
    const page = await open("screen=exchange&state=normal&tab=balances");
    await page.getByRole("searchbox", { name: "Search assets" }).fill("us");
    await row(page, "USDC").waitFor();
    await row(page, "ETH").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitemradio", { name: "Farm 014 deposit" }).click();
    await expect
      .poll(() => page.getByRole("button", { name: "Account" }).textContent())
      .toBe("Farm 014 deposit");
    const refresh = page.getByRole("button", { name: "Refresh balances" });
    await refresh.click();
    await expect.poll(() => refresh.isEnabled()).toBe(true);
    await page.close();
  }, 60_000);

  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    "state=many",
    "state=normal&sort=desc&by=free",
    "state=many&sort=asc&by=sym",
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=exchange&tab=balances&${query}`, {
        width: 1200,
        height: 800,
      });
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const table = document.querySelector("table")?.parentElement;
        const sideways = table ? table.scrollWidth > table.clientWidth : false;
        const page = root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
        return [page, sideways];
      });
      expect(scrolls).toEqual([false, false]);
      await page.close();
    },
    60_000,
  );
});
