import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The wallets screen (W01) in a real browser, on the stub build: the window of drawn rows, the card that scrolls
// instead of the page, and no scroll bar of the page in any reference state at the smallest window.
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

const drawnRows = (page: Page) => page.locator("tbody tr[data-id]").count();

/** Whether the page (not a card) has a scroll bar either way. */
const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
  });

describe("the wallets screen in Chrome (W01)", () => {
  it("draws a window of the 1200 rows and scrolls the card, not the page", async () => {
    const page = await wallets("state=many");
    const table = page.getByRole("table", { name: "Wallets" });
    expect(await table.getAttribute("aria-rowcount")).toBe("1201");
    expect(await drawnRows(page)).toBeLessThan(60);
    const scroller = table.locator("xpath=..");
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    // The last row of the shown order (aria-rowindex counts the header row as 1).
    await page.waitForFunction(
      () => document.querySelector('tbody tr[aria-rowindex="1201"]') !== null,
    );
    expect(await drawnRows(page)).toBeLessThan(60);
    expect(await pageScrolls(page)).toBe(false);
    await page.close();
  }, 60_000);

  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=offline",
    "state=many",
    "state=long",
    "state=selected",
    "state=pool",
    "state=normal&sort=asc&by=label",
    "state=many&sort=desc&by=upd",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await wallets(query, { width: 1200, height: 800 });
      expect(await pageScrolls(page)).toBe(false);
      const sideways = await page.evaluate(() =>
        [...document.querySelectorAll("table")].some((t) => {
          const box = t.parentElement;
          return box !== null && box.scrollWidth > box.clientWidth;
        }),
      );
      expect(sideways).toBe(false);
      await page.close();
    },
    60_000,
  );
});
