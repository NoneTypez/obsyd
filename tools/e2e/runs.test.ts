import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The runs screen (RN02) in a real browser, on the stub build: no scroll bar of the page and no sideways table
// scroll in any reference state at the smallest window; pause and resume a run and reach a row menu by keyboard.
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

async function runs(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=runs&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

/** Whether the page (not a card) has a scroll bar either way, or a table scrolls sideways. */
const overflows = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const pageScrolls =
      root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
    const sideways = [...document.querySelectorAll("table")].some((t) => {
      const box = t.parentElement;
      return box !== null && box.scrollWidth > box.clientWidth;
    });
    return pageScrolls || sideways;
  });

describe("the runs screen in Chrome (RN02)", () => {
  it.each([
    "state=normal",
    "state=idle",
    "state=loading",
    "state=empty",
    "state=error",
    "state=many",
    "state=long",
    "state=long&group=stopped",
    "state=normal&overlay=run-menu&target=h1",
    "state=normal&overlay=run-toasts",
    "state=normal&sort=desc&by=acts",
    "state=long&sort=asc&by=spent",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await runs(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("pauses and resumes a run from the keyboard", async () => {
    const page = await runs("state=normal");
    const card = page.getByRole("article", { name: "Nebula L2 · claim" });
    await card.getByRole("button", { name: "Pause" }).press("Enter");
    await expect.poll(() => card.getByText("Paused").count()).toBe(1);
    await card.getByRole("button", { name: "Resume" }).press("Enter");
    await expect.poll(() => card.getByText("Running").count()).toBe(1);
    await page.close();
  }, 60_000);

  it("shows the two toasts of runs that ended", async () => {
    const page = await runs("state=normal&overlay=run-toasts");
    await expect.poll(() => page.getByText("Run finished").count()).toBe(1);
    await expect.poll(() => page.getByText("Run failed").count()).toBe(1);
    await page.close();
  }, 60_000);

  it("opens a row menu from the keyboard", async () => {
    const page = await runs("state=normal");
    const more = page
      .locator(`tbody tr[data-id="h1"]`)
      .getByRole("button", { name: "More actions" });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByRole("menuitem", { name: "Open run" }).count()).toBe(1);
    await page.close();
  }, 60_000);
});
