import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The exchange card (E03) in a real browser, on the stub build: from the list into the card of Binance, adding a
// sub-account after a key check, removing one; no reference state of the accounts tab scrolls the page or sideways
// at 1200×800, and the table itself does not scroll sideways.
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

describe("the exchange card in Chrome (E03)", () => {
  it("opens the card of Binance from the exchanges list and goes back", async () => {
    const page = await open("screen=exchanges&state=normal");
    await page.getByRole("button", { name: "Binance" }).click();
    await page.getByRole("heading", { level: 1, name: "Binance" }).waitFor();
    await row(page, "Farm 014 deposit").waitFor();
    await page.getByRole("button", { name: "Exchanges" }).click();
    await page.getByRole("heading", { level: 1, name: "Exchanges" }).waitFor();
    await page.close();
  }, 60_000);

  it("adds a sub-account after a good key check", async () => {
    const page = await open("screen=exchange&state=normal&tab=accounts");
    await page.getByRole("button", { name: "Add subaccount keys" }).click();
    const dialog = page.getByRole("dialog", { name: "Add subaccount keys" });
    await dialog.getByLabel("Account label").fill("Farm 051 deposit");
    await dialog.getByLabel("UID").fill("48299001");
    await dialog.getByLabel("API key").fill("fictional-key");
    // check:secrets-allow: a fictional value typed into the field
    await dialog.getByLabel("API secret").fill("fictional-value");
    await dialog.getByRole("button", { name: "Check key" }).click();
    await dialog.waitFor({ state: "detached" });
    await row(page, "Farm 051 deposit").getByText("48299001").waitFor();
    await page.close();
  }, 60_000);

  it("removes a sub-account from its row menu", async () => {
    const page = await open("screen=exchange&state=normal&tab=accounts");
    await row(page, "Farm 022 deposit").getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Remove account" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove Farm 022 deposit?" });
    await dialog.getByRole("button", { name: "Remove account" }).click();
    await dialog.waitFor({ state: "detached" });
    await row(page, "Farm 022 deposit").waitFor({ state: "detached" });
    expect(await page.getByRole("row").count()).toBe(7);
    await page.close();
  }, 60_000);

  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    "state=long",
    "state=normal&ex=kucoin",
    "state=normal&ex=okx",
    "state=normal&sort=asc&by=label",
    "state=long&sort=asc&by=usd",
    "state=normal&overlay=account-add",
    "state=normal&overlay=acc-menu&target=a1",
    "state=normal&overlay=acc-remove&target=a1",
    "state=normal&overlay=perm-info&target=a0",
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=exchange&tab=accounts&${query}`, {
        width: 1200,
        height: 800,
      });
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : true;
        const table = document.querySelector("table")?.parentElement;
        const sideways = table ? table.scrollWidth > table.clientWidth : false;
        const page = root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
        return [page, sideways, fits];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );
});
