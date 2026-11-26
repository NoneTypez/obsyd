import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The states of a project card the reference does not draw (J04): long profile names in the matrix and the volume,
// a long note, 200 profiles to choose from in «Mark done manually». At the smallest window (1200×800) nothing
// scrolls the page or a table sideways, a long name is cut on one line with the whole name in its title, and a
// long list stays inside the window.
let server: StaticServer;
let browser: Browser;
const SIZE = { width: 1200, height: 800 };

beforeAll(async () => {
  server = await serveDirectory(STUB_BUILD);
  browser = await chromium.launch({ channel: "chrome", headless: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: SIZE });
  await page.goto(`${server.url}/?screen=project&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

/** Whether the page has a scroll bar either way, or a table scrolls sideways. */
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

/** The first long name of the table: whether it is cut, its title, and the heights of its row and a short row. */
const longName = (page: Page) =>
  page.evaluate(() => {
    // Only rows with a profile: the virtual window puts two empty spacer rows around the drawn ones.
    const rows = [...document.querySelectorAll("tbody tr")].filter((r) =>
      (r.textContent ?? "").includes("Farm"),
    );
    const long = rows.find((r) => (r.textContent ?? "").includes("airdrop farm"));
    const short = rows.find((r) => !(r.textContent ?? "").includes("airdrop farm"));
    const cut = long?.querySelector("td [title]");
    return {
      title: cut?.getAttribute("title") ?? null,
      cut: cut ? cut.scrollWidth > cut.clientWidth : false,
      heights: [long?.getBoundingClientRect().height, short?.getBoundingClientRect().height],
    };
  });

describe("the project states the reference does not draw, in Chrome (J04)", () => {
  it.each([
    "tab=progress&state=long",
    "tab=volume&state=long",
    "tab=notes&state=long",
    "tab=progress&state=many&overlay=mark-done",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it.each(["progress", "volume"])(
    "cuts a long profile name on one line and keeps it whole in the title: %s",
    async (tab) => {
      const page = await open(`tab=${tab}&state=long`);
      const name = await longName(page);
      expect(name.title).toMatch(/^Farm \d{3} · airdrop farm/);
      expect(name.cut).toBe(true);
      expect(name.heights[0]).toBeCloseTo(name.heights[1] ?? 0, 1);
      await page.close();
    },
    60_000,
  );

  it("scrolls a long note inside its field, with the saved line in the window", async () => {
    const page = await open("tab=notes&state=long");
    const field = page.getByRole("textbox", { name: "Notes" });
    expect(await field.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    const saved = await page.getByText("Saved").boundingBox();
    expect((saved?.y ?? SIZE.height) + (saved?.height ?? 0)).toBeLessThanOrEqual(SIZE.height);
    await page.close();
  }, 60_000);

  it("keeps a list of many profiles inside the window and marks the last one with the keyboard", async () => {
    const page = await open("tab=progress&state=many&overlay=mark-done");
    const dialog = page.getByRole("dialog", { name: "Mark a task done" });
    await dialog.getByRole("button", { name: /^Profile/ }).focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    const items = menu.getByRole("menuitemradio");
    expect(await items.count()).toBeGreaterThan(20);
    const box = await menu.boundingBox();
    expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? SIZE.height + 1)).toBeLessThanOrEqual(SIZE.height);
    const last = (await items.last().textContent()) ?? "";
    await page.keyboard.press("End");
    await expect
      .poll(() => items.last().evaluate((el) => el === document.activeElement))
      .toBe(true);
    expect(await items.last().isVisible()).toBe(true);
    const lastBox = await items.last().boundingBox();
    expect((lastBox?.y ?? SIZE.height) + (lastBox?.height ?? 0)).toBeLessThanOrEqual(SIZE.height);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => dialog.getByRole("button", { name: /^Profile/ }).textContent())
      .toContain(last.trim());
    await page.close();
  }, 60_000);

  it("opens the long list of profiles under its field on a click, choosing nothing by itself", async () => {
    const page = await open("tab=progress&state=many&overlay=mark-done");
    const field = page.getByRole("dialog").getByRole("button", { name: /^Profile/ });
    const before = await field.textContent();
    await field.click();
    const menu = page.getByRole("menu");
    await menu.waitFor();
    const under = await field.boundingBox();
    const box = await menu.boundingBox();
    expect(box?.y ?? 0).toBeGreaterThanOrEqual((under?.y ?? 0) + (under?.height ?? 0));
    expect((box?.y ?? 0) + (box?.height ?? SIZE.height + 1)).toBeLessThanOrEqual(SIZE.height);
    expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(await field.textContent()).toBe(before);
    await page.close();
  }, 60_000);
});
