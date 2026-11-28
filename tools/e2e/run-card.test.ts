import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The run card (RN04) in a real browser, on the stub build: no scroll bar of the page and no sideways table scroll
// in any reference state at the smallest window; a stop and «Retry failed» by keyboard; the card from the list.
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

async function open(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?${query}&lang=en`);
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

describe("the run card in Chrome (RN04)", () => {
  it.each([
    "state=running",
    "state=paused",
    "state=stopped-user",
    "state=stopped-limit",
    "state=done",
    "state=done-errors",
    "state=failed",
    "state=loading",
    "state=error",
    "state=many",
    "state=long",
    "state=running&overlay=run-stop",
    "state=running&overlay=run-retry",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=run&${query}`);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("stops a running run by keyboard after its confirmation", async () => {
    const page = await open("screen=run&state=running");
    await page.getByRole("button", { name: "Stop" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Stop this run?" });
    await expect.poll(() => dialog.isVisible()).toBe(true);
    await dialog.getByRole("button", { name: "Stop run" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByText(/You stopped this run/).isVisible()).toBe(true);
    expect(await page.getByRole("button", { name: "Run the rest" }).isVisible()).toBe(true);
    await page.close();
  }, 60_000);

  it("retries the failed targets of a running run by keyboard", async () => {
    const page = await open("screen=run&state=running");
    await page.getByRole("button", { name: "Retry failed" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Retry failed targets?" });
    await expect.poll(() => dialog.isVisible()).toBe(true);
    await dialog.getByRole("button", { name: "Retry" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => dialog.isVisible()).toBe(false);
    const table = page.getByRole("table", { name: "Targets" });
    expect(await table.getByText("Failed", { exact: true }).count()).toBe(0);
    await page.close();
  }, 60_000);

  it("opens from the runs list by the name of a run that goes on", async () => {
    const page = await open("screen=runs&state=normal");
    await page
      .getByRole("article", { name: "Nebula L2 · claim" })
      .getByRole("button", { name: "Open" })
      .click();
    await expect.poll(() => page.getByRole("log", { name: "Live log" }).isVisible()).toBe(true);
    expect(page.url()).toContain("#/runs/r1");
    await page.close();
  }, 60_000);
});
