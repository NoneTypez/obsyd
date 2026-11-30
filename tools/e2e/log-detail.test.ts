import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The details of a journal line and the journal's export (L02) in a real browser, on the stub build: the seven
// reference states have no page scroll at the smallest window; a line opens and closes by keyboard with the focus
// back on its row, «Open run» leads to the run's card, «Export CSV» opens the set of the open tab with its period.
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

async function journal(query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${server.url}/?screen=log&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
  });

describe("the details and the export of the journal in Chrome (L02)", () => {
  it.each([
    "state=normal&overlay=log-event&target=r1-5",
    "state=long&overlay=log-event&target=r1-5",
    "state=normal&overlay=log-event&target=t0",
    "state=normal&overlay=log-export",
    "state=normal&overlay=log-export-done",
    "state=normal&tab=audit&overlay=log-export-audit",
    "state=normal&tab=audit&overlay=log-export-done",
  ])("has no page scroll at 1200×800: %s", async (query) => {
    const page = await journal(query);
    expect(await page.getByRole("dialog").count()).toBe(1);
    expect(await pageScrolls(page)).toBe(false);
    await page.close();
  });

  it("opens a line by keyboard, closes it with Escape back on the row, and opens its run", async () => {
    const page = await journal("state=normal");
    const line = page.getByRole("button", { name: "Open event details" }).nth(1);
    await line.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByRole("dialog", { name: "Event" });
    await panel.waitFor();
    expect(await panel.getByText("Farm 033: step started").count()).toBe(1);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "detached" });
    // The focus goes back to the row's message once the panel is gone.
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-event") === true);
    expect(await line.evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.press("Enter");
    await panel.getByRole("button", { name: "Open run" }).click();
    await page.waitForURL(/#\/runs\/r1$/);
    await page.close();
  });

  it("exports the set of the open tab with the last seven days first", async () => {
    const page = await journal("state=normal&tab=audit");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const dialog = page.getByRole("dialog", { name: "Export data" });
    await dialog.getByRole("heading", { name: "Audit log" }).waitFor();
    expect(await dialog.getByRole("button", { name: /Period/ }).innerText()).toContain(
      "Last 7 days",
    );
    await page.close();
  });
});
