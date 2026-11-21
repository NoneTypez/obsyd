import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// «Export CSV» of the wallets screen (W08) in a real browser, on the stub build: Enter on the toolbar button opens
// the export of every wallet, the row menu opens the export of its row, Escape closes and the focus comes back.
// The seven reference states at 1200×800 are checked by `export.test.ts`.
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

async function wallets(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${server.url}/?screen=wallets&state=normal&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

describe("exporting wallets in Chrome (W08)", () => {
  it("opens from the toolbar by keyboard and gives the focus back", async () => {
    const page = await wallets();
    const opener = page.locator('[aria-label="Export CSV"]').first();
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Export data" });
    await dialog.getByText(/^All \d+ wallets$/).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await expect.poll(() => opener.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.close();
  }, 60_000);

  it("exports the one wallet of a row menu", async () => {
    const page = await wallets();
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menuitem", { name: "Export CSV" }).click();
    await page
      .getByRole("dialog", { name: "Export data" })
      .getByText("1 selected wallet")
      .waitFor();
    await page.close();
  }, 60_000);
});
