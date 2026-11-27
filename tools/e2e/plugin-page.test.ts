import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The card of one plugin (PL05) in a real browser, on the stub build: no scroll bar of the page and no sideways
// table scroll in any of its reference states at the smallest window; from the list to the card and back with the
// keyboard; turning a plugin off from the card.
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

/** Whether the page (not a panel) has a scroll bar either way, or a table scrolls sideways. */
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

// Every reference state of the task: `plugin` (9).
const QUERIES = loadStates()
  .filter((entry) => entry.screen === "plugin")
  .map((entry) => entry.query);

describe("the plugin card in Chrome (PL05)", () => {
  it("covers the 9 reference states of the task", () => {
    expect(QUERIES).toHaveLength(9);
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

  it("opens the card from the list with the keyboard and goes back", async () => {
    const page = await open("?screen=plugins&state=normal");
    await page.getByRole("button", { name: /^claim/ }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("region", { name: "Manifest" }).getByText("src/index.ts").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("claim");
    await page.getByRole("button", { name: "Plugins" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("searchbox", { name: "Search plugins" }).waitFor();
    await page.close();
  });

  it("turns the plugin off from the card after the question", async () => {
    const page = await open("?screen=plugin&state=normal&target=mint");
    await page.getByRole("button", { name: "Disable" }).click();
    const dialog = page.getByRole("dialog", { name: "Disable mint?" });
    await dialog.getByRole("button", { name: "Disable" }).click();
    await page.getByRole("button", { name: "Enable" }).waitFor();
    expect(await page.getByText("Disabled", { exact: true }).count()).toBe(1);
    await page.close();
  });
});
