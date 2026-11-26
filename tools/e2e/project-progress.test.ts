import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The progress, volume and notes tabs of a project card (J03) in a real browser, on the stub build: no scroll bar of
// the page and no sideways table scroll in any reference state at the smallest window; «Mark done manually» marks
// with the keyboard and the matrix shows it; the notes save themselves.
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

const farm014 = (page: Page) =>
  page.getByRole("row").filter({ hasText: "Farm 014" }).locator("td").last().textContent();

describe("the progress, volume and notes of a project in Chrome (J03)", () => {
  it.each([
    "tab=progress&state=normal",
    "tab=progress&state=loading",
    "tab=progress&state=empty",
    "tab=progress&state=error",
    "tab=progress&state=many",
    "tab=progress&state=normal&owner=incomplete",
    "tab=volume&state=normal",
    "tab=volume&state=loading",
    "tab=volume&state=empty",
    "tab=volume&state=error",
    "tab=volume&state=many",
    "tab=notes&state=normal",
    "tab=notes&state=loading",
    "tab=notes&state=empty",
    "tab=notes&state=error",
    "tab=checklist&state=normal&overlay=mark-done",
    "tab=checklist&state=normal&overlay=mark-done-wallet",
    "tab=progress&state=normal&overlay=mark-done",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=project&${query}`);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("marks a task done for a profile with the keyboard, and the matrix counts it", async () => {
    const page = await open("screen=project&tab=progress&state=normal");
    expect(await farm014(page)).toBe("6 of 8");
    await page.getByRole("button", { name: "Mark done manually" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Mark a task done" });
    await dialog.getByRole("button", { name: /^Task/ }).click();
    await page.getByRole("menuitemradio", { name: "Mint the season pass" }).click();
    await expect
      .poll(() => dialog.getByRole("button", { name: /^Profile/ }).textContent())
      .toContain("Farm 014");
    await dialog.getByRole("button", { name: "Mark done" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => dialog.count()).toBe(0);
    await expect.poll(() => farm014(page)).toBe("7 of 8");
    await page.close();
  }, 60_000);

  it("keeps the notes typed after the card is opened again", async () => {
    const page = await open("screen=project&tab=notes&state=normal");
    const field = page.getByRole("textbox", { name: "Notes" });
    await field.fill("Re-check the form.");
    await page.getByRole("tab", { name: "Checklist" }).click();
    await page.getByRole("tab", { name: "Notes" }).click();
    await expect.poll(() => field.inputValue()).toBe("Re-check the form.");
    expect(await page.getByText("Saved").count()).toBe(1);
    await page.close();
  }, 60_000);
});
