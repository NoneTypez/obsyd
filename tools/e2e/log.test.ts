import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The journal (L01) in a real browser, on the stub build: no scroll bar of the page and no sideways table scroll
// in any reference state at the smallest window; the tabs, the level filter, the order and «Load more» by keyboard.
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

async function journal(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=log&${query}&lang=en`);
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

const firstCell = (page: Page, column: number) =>
  page.locator("tbody tr[aria-rowindex]").first().locator("td").nth(column).innerText();

describe("the journal in Chrome (L01)", () => {
  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=many",
    "state=long",
    "state=normal&group=error",
    "state=normal&sort=asc",
    "state=normal&run=r1",
    "state=normal&run=h6",
    "state=normal&tab=audit",
    "state=loading&tab=audit",
    "state=empty&tab=audit",
    "state=error&tab=audit",
    "state=many&tab=audit",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await journal(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("filters the errors, turns the order and reads more from the keyboard", async () => {
    const page = await journal("state=many");
    await page.getByRole("button", { name: "3 unread errors" }).press("Enter");
    await expect
      .poll(() =>
        page.getByRole("button", { name: "Errors", exact: true }).getAttribute("aria-pressed"),
      )
      .toBe("true");
    await expect.poll(() => firstCell(page, 3)).toBe("Error");
    await page.getByRole("button", { name: "All", exact: true }).press("Enter");
    await page
      .getByRole("button", { name: "Time, newest first. Show oldest first." })
      .press("Enter");
    await expect
      .poll(() => page.getByRole("columnheader", { name: /Time/ }).getAttribute("aria-sort"))
      .toBe("ascending");
    await page
      .getByRole("button", { name: "Time, oldest first. Show newest first." })
      .press("Enter");
    await page.getByRole("button", { name: "Load more" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByText("Showing 400 of 10,482 events").count()).toBe(0);
    await page.close();
  }, 60_000);

  it("moves between the tabs with the arrows", async () => {
    const page = await journal("state=normal");
    await page.getByRole("tab", { name: /Runs/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => page.getByText("Audit records never contain keys, passwords or secrets.").count())
      .toBe(1);
    expect(await page.getByRole("button", { name: /unread/ }).count()).toBe(0);
    await page.close();
  }, 60_000);
});
