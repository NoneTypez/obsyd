import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The edit mode of the dashboard (B05) in a real browser, on the stub build: a layout changed by the handles, the
// size menu and «×» outlives a reload (the stub keeps it in `sessionStorage`, as the core keeps it over a restart:
// criterion 1); «Reset layout» brings the default back; no page scroll and nothing sideways at 1200×800.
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

const ready = (page: Page) =>
  page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);

async function dashboard(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=dashboard&${query}&lang=en`);
  await ready(page);
  return page;
}

const settled = (page: Page) =>
  page.waitForFunction(() =>
    (document.querySelector('[role="dialog"], [role="menu"]')?.getAnimations() ?? []).every(
      (animation) => animation.playState === "finished",
    ),
  );

/** Every tile on the grid with its place, in the order drawn. */
const layoutOf = (page: Page) =>
  page.$$eval("[data-widget]", (tiles) =>
    tiles.map((tile) => {
      const style = (tile as HTMLElement).style;
      const cell = (name: string) => Number(style.getPropertyValue(name));
      return {
        id: tile.getAttribute("data-widget"),
        x: cell("--x"),
        y: cell("--y"),
        w: cell("--w"),
        h: cell("--h"),
      };
    }),
  );

const overflows = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const pageScrolls =
      root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
    const grid = document.querySelector("[data-widget]")?.parentElement;
    const boxes = [...document.querySelectorAll("[data-widget]"), ...(grid ? [grid] : [])];
    return pageScrolls || boxes.some((box) => box.scrollWidth > box.clientWidth + 1);
  });

describe("the edit mode of the dashboard in Chrome (B05)", () => {
  it.each([
    "state=edit",
    "state=edit-empty",
    "state=edit&overlay=size-menu&target=balance",
    "state=edit-empty&overlay=edit-add",
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (query) => {
      const page = await dashboard(query);
      await settled(page);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("keeps a changed layout over a reload and resets it to the default (criterion 1)", async () => {
    const page = await dashboard("state=normal", { width: 1440, height: 900 });
    const before = await layoutOf(page);
    await page.getByRole("button", { name: "Customize" }).click();
    const tile = (name: string) => page.getByRole("region", { name });
    await tile("Statistics").getByRole("button", { name: "Remove widget" }).click();
    await tile("Total balance").getByRole("button", { name: "Size" }).click();
    await page.getByRole("menuitemradio").filter({ hasText: "12 × 3" }).click();
    const corner = await page.locator('[data-widget="top"] [data-resize]').boundingBox();
    if (!corner) throw new Error("no resize handle");
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(corner.x + 130, corner.y + corner.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Customize" }).waitFor();

    const changed = await layoutOf(page);
    expect(changed.map((t) => t.id)).not.toContain("stats");
    expect(changed.find((t) => t.id === "balance")).toMatchObject({ w: 12, h: 3 });
    expect(changed.find((t) => t.id === "top")?.w).toBe(4);
    await page.reload();
    await ready(page);
    expect(await layoutOf(page)).toEqual(changed);

    await page.getByRole("button", { name: "Customize" }).click();
    await page.getByRole("button", { name: "Reset layout" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Customize" }).waitFor();
    await page.reload();
    await ready(page);
    expect(await layoutOf(page)).toEqual(before);
    await page.close();
  }, 60_000);
});
