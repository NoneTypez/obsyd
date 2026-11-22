import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The exchanges screen (E02) in a real browser, on the stub build: connecting BingX with a key check, cancelling
// after a good check, disconnecting Binance; no reference state scrolls the page or sideways at 1200×800.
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

async function exchanges(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=exchanges&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

async function checkKey(page: Page, name: string) {
  await row(page, name).getByRole("button", { name: "Connect" }).click();
  const dialog = page.getByRole("dialog", { name: `Connect ${name}` });
  await dialog.getByLabel("API key").fill("fictional-key");
  // check:secrets-allow: a fictional value typed into the field
  await dialog.getByLabel("API secret").fill("fictional-value");
  await dialog.getByRole("button", { name: "Check key" }).click();
  await dialog.getByText(`${name} accepted the key`).waitFor();
  return dialog;
}

describe("the exchanges screen in Chrome (E02)", () => {
  it("connects BingX after a good key check", async () => {
    const page = await exchanges("state=normal");
    const dialog = await checkKey(page, "BingX");
    await dialog.getByRole("button", { name: "Connect BingX" }).click();
    await dialog.waitFor({ state: "detached" });
    await row(page, "BingX").getByText("Connected", { exact: true }).waitFor();
    await page.close();
  }, 60_000);

  it("leaves HTX not connected when the dialog is cancelled after the check", async () => {
    const page = await exchanges("state=normal");
    const dialog = await checkKey(page, "HTX");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await row(page, "HTX").getByRole("button", { name: "Connect" }).waitFor();
    await page.close();
  }, 60_000);

  it("disconnects Binance from its row menu", async () => {
    const page = await exchanges("state=normal");
    await row(page, "Binance").getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Disconnect" }).click();
    const dialog = page.getByRole("dialog", { name: "Disconnect Binance?" });
    await dialog.getByRole("button", { name: "Disconnect" }).click();
    await dialog.waitFor({ state: "detached" });
    await row(page, "Binance").getByText("Not connected", { exact: true }).waitFor();
    await page.close();
  }, 60_000);

  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    ...[
      "ex-menu",
      "connect",
      "connect-pass",
      "connect-checking",
      "connect-ok",
      "connect-withdraw",
      "connect-error",
      "disconnect",
    ].map((overlay) => `state=normal&overlay=${overlay}`),
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (query) => {
      const page = await exchanges(query, { width: 1200, height: 800 });
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : true;
        return [root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight, fits];
      });
      expect(scrolls).toEqual([false, true]);
      await page.close();
    },
    60_000,
  );
});
