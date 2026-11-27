import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The plugins screen (PL04) in a real browser, on the stub build: no scroll bar of the page and no sideways table
// scroll in any of its reference states at the smallest window; the install wizard with the keyboard, the switch,
// the deletion.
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

async function open(query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${server.url}/${query}&lang=en`);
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

// Every reference state of the task: `plugins[overlay!=plugin-export]` (29).
const QUERIES = loadStates()
  .filter((entry) => entry.screen === "plugins" && entry.overlay !== "plugin-export")
  .map((entry) => entry.query);

describe("the plugins screen in Chrome (PL04)", () => {
  it("covers the 29 reference states of the task", () => {
    expect(QUERIES).toHaveLength(29);
  });

  it.each(QUERIES)(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("installs a plugin with the keyboard and lists it at once, off", async () => {
    const page = await open("?screen=plugins&state=normal");
    await page.getByRole("button", { name: "Install plugin" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Install a plugin" });
    await dialog.getByRole("button", { name: "Choose a plugin folder" }).focus();
    await page.keyboard.press("Enter");
    await dialog.getByText("6 files").waitFor();
    await dialog.getByRole("button", { name: "Check the package" }).focus();
    await page.keyboard.press("Enter");
    await dialog.getByText("The package passed the check").waitFor();
    await dialog.getByRole("checkbox").focus();
    await page.keyboard.press("Space");
    await dialog.getByRole("button", { name: "Install plugin" }).focus();
    await page.keyboard.press("Enter");
    await page.getByText("recap installed").waitFor();
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    const row = page.locator("tr[data-id=recap]");
    await expect.poll(() => row.getByRole("switch", { name: "Enable recap" }).count()).toBe(1);
    await page.close();
  }, 60_000);

  it("turns a plugin on with a toast and deletes one after the confirmation", async () => {
    const page = await open("?screen=plugins&state=normal");
    await page.getByRole("switch", { name: "Enable probe" }).click();
    await page.getByText("probe enabled").waitFor();
    await page.locator("tr[data-id=mint]").getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page
      .getByRole("dialog", { name: "Delete mint?" })
      .getByRole("button", { name: "Delete plugin" })
      .click();
    await expect.poll(() => page.locator("tr[data-id=mint]").count()).toBe(0);
    await page.close();
  }, 60_000);
});
