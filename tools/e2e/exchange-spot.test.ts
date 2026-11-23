import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The spot tab of an exchange card (E07) in a real browser, on the stub build: from the deposit addresses to the
// spot with the keyboard, a limit order that keeps its amount, a sale confirmed by its number of orders; no
// reference state of the tab scrolls the page or sideways at 1200×800.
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

describe("the spot tab in Chrome (E07)", () => {
  it("reaches the spot tab from the deposit addresses with the keyboard", async () => {
    const page = await open("screen=exchange&state=normal&tab=addresses");
    await page.getByRole("tab", { name: "Deposit addresses" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await row(page, "PYTH").waitFor();
    expect(new URL(page.url()).hash).toBe("#/exchanges/binance/spot");
    await page.close();
  }, 60_000);

  it("places a limit order whose amount stays when the type changes", async () => {
    const page = await open("screen=exchange&state=normal&tab=spot");
    await page.getByRole("button", { name: "New order" }).click();
    const dialog = page.getByRole("dialog", { name: "Spot order" });
    await dialog.getByLabel("Amount").fill("1000");
    await dialog.getByText("Limit", { exact: true }).click();
    expect(await dialog.getByLabel("Amount").inputValue()).toBe("1000");
    await dialog.getByLabel("Price").fill("0.83");
    await expect.poll(() => dialog.getByText("$830.00").count()).toBe(1);
    await dialog.getByRole("button", { name: "Place order" }).click();
    await page.getByRole("dialog", { name: "Order placed" }).waitFor();
    await page.close();
  }, 60_000);

  it("sells two assets after their number of orders is typed", async () => {
    const page = await open("screen=exchange&state=normal&tab=spot");
    for (const asset of ["ARB", "TIA"]) {
      await row(page, asset).getByRole("checkbox").focus();
      await page.keyboard.press("Space");
    }
    await page.getByRole("button", { name: "Sell selected" }).click();
    await page.getByRole("button", { name: "Preview" }).click();
    await page.getByRole("dialog", { name: "Review the sale" }).waitFor();
    await page.getByRole("button", { name: "Sell", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "Confirm the sale" });
    await confirm.getByLabel("Type the number of orders to confirm").fill("2");
    await confirm.getByRole("button", { name: "Sell now" }).click();
    await page.getByRole("dialog", { name: "Sale finished" }).waitFor();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.close();
  }, 60_000);

  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    "state=selected",
    "state=normal&sort=asc&by=amount",
    "state=selected&sort=desc&by=accounts",
    ...["order", "order-limit", "order-error", "order-done", "spot-menu"].map(
      (o) => `state=normal&overlay=${o}`,
    ),
    ...["config", "preview", "confirm", "progress", "partial", "done"].map(
      (o) => `state=selected&overlay=sell-${o}`,
    ),
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=exchange&tab=spot&${query}`, { width: 1200, height: 800 });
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
