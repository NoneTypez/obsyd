import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The transfer dialog of an exchange card (E06) in a real browser, on the stub build: opened with the keyboard
// from the head of the card, the amount understood as it is typed, a key without the withdrawal right told before
// anything is sent, a deposit of the selected wallets; neither reference state scrolls the page at 1200×800.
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

const next = (page: Page) => page.getByRole("button", { name: "Review transfers" });

describe("the transfer dialog in Chrome (E06)", () => {
  it("opens a deposit with the keyboard, understands the amount and gives the focus back", async () => {
    const page = await open("screen=exchange&state=normal&tab=accounts");
    const opener = page.getByRole("button", { name: "Deposit to exchange" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
    await dialog.waitFor();
    await dialog.getByText("7 wallets").waitFor();
    expect(await next(page).isDisabled()).toBe(true);
    await dialog.getByLabel("Amount").fill("0.01");
    await dialog.getByText("0.01 ETH from each wallet").waitFor();
    await expect.poll(() => next(page).isEnabled()).toBe(true);
    await dialog.getByLabel("Amount").fill("abc");
    await dialog.getByText(/^Not understood/).waitFor();
    expect(await next(page).isDisabled()).toBe(true);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await expect.poll(() => opener.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.close();
  }, 60_000);

  it("tells that a key cannot withdraw before anything is sent", async () => {
    const page = await open("screen=exchange&state=normal&tab=accounts");
    await page.getByRole("button", { name: "Withdraw to wallet" }).click();
    const dialog = page.getByRole("dialog", { name: "Withdraw from Binance" });
    await dialog.getByText("705.6 USDC available").waitFor();
    await dialog.getByLabel("Amount").fill("50");
    await dialog.getByText("50 USDC to each wallet").waitFor();
    await expect.poll(() => next(page).isEnabled()).toBe(true);
    await dialog.getByLabel("From account").click();
    await page.getByRole("menuitemradio", { name: "Farm 022 deposit" }).click();
    const alert = dialog.getByRole("alert");
    await alert.waitFor();
    expect(await alert.textContent()).toContain("This key cannot withdraw");
    expect(await next(page).isDisabled()).toBe(true);
    await page.close();
  }, 60_000);

  it("deposits from the wallets of the selected rows of the addresses tab", async () => {
    const page = await open("screen=exchange&state=selected&tab=addresses");
    const bar = page.getByRole("toolbar", { name: "Selection actions" });
    await bar.getByRole("button", { name: "Deposit to exchange" }).click();
    const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
    await dialog.getByText("3 wallets").waitFor();
    await page.close();
  }, 60_000);

  it.each(["deposit", "withdraw"])(
    "has no page scroll and stays inside the window at 1200×800: %s",
    async (direction) => {
      const query = `screen=exchange&state=normal&overlay=transfer&tab=accounts&ex=binance&dir=${direction}`;
      const page = await open(query, { width: 1200, height: 800 });
      const box = await page.getByRole("dialog").boundingBox();
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
      });
      expect(scrolls).toBe(false);
      expect(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1200).toBe(true);
      expect(box && box.y + box.height <= 800).toBe(true);
      await page.close();
    },
    60_000,
  );
});
