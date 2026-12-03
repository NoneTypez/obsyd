import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The networks and data sources of the settings (S02) in a real browser, on the stub build: no scroll bar of the
// page and no sideways table scroll in any of the 17 reference states at the smallest window; the source dialog
// driven with the keyboard from «Edit» to «Save».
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

const QUERIES = loadStates()
  .filter(
    (entry) => entry.screen === "settings" && ["networks", "sources"].includes(entry.tab ?? ""),
  )
  .map((entry) => entry.query);

describe("the networks and data sources in Chrome (S02)", () => {
  it("covers the 17 reference states of the task", () => {
    expect(QUERIES).toHaveLength(17);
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

  it("checks and saves an own source with the keyboard", async () => {
    const page = await open("?screen=settings&state=normal&tab=networks&net=partial");
    await page.getByRole("button", { name: "Edit Bitcoin" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Source for Bitcoin" });
    await dialog.getByLabel("My own RPC").focus();
    await page.keyboard.press("Space");
    await dialog.getByLabel("RPC address").fill("https://mempool.example/api");
    await page.keyboard.press("Enter");
    await dialog.getByText("Works. Replied in 118 ms.").waitFor();
    await dialog.getByRole("button", { name: "Save" }).focus();
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "detached" });
    await page.close();
  }, 60_000);
});
