import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The exchanges and proxies of the settings (S03) in a real browser, on the stub build: no scroll bar of the page
// and no sideways table scroll in any of the 15 reference states at the smallest window; a proxy edited, checked
// and deleted with the keyboard.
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
    (entry) => entry.screen === "settings" && ["exchanges", "proxies"].includes(entry.tab ?? ""),
  )
  .map((entry) => entry.query);

const PROXIES = "?screen=settings&state=normal&tab=proxies";

async function openMenu(page: Page, host: string) {
  // The menu of the step before closes with an animation first.
  await expect.poll(() => page.getByRole("menu").count()).toBe(0);
  const row = page.getByRole("row").filter({ hasText: host });
  await row.getByRole("button", { name: "More actions" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menu").waitFor();
}

describe("the exchanges and proxies in Chrome (S03)", () => {
  it("covers the 15 reference states of the task", () => {
    expect(QUERIES).toHaveLength(15);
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

  it("edits, checks and deletes a proxy with the keyboard", async () => {
    const page = await open(PROXIES);
    await openMenu(page, "198.51.100.31");
    await page.getByRole("menuitem", { name: "Edit" }).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Edit proxy" });
    await dialog.getByLabel("Port").fill("1081");
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Save proxy" }).waitFor();
    await page.keyboard.press("Enter");
    await dialog.waitFor({ state: "detached" });
    await page.getByRole("row").filter({ hasText: "1081" }).waitFor();

    await openMenu(page, "198.51.100.31");
    await page.getByRole("menuitem", { name: "Check" }).focus();
    await page.keyboard.press("Enter");
    await page.getByText("198.51.100.31 replied in 182 ms.").waitFor();

    await openMenu(page, "203.0.113.60");
    await page.getByRole("menuitem", { name: "Delete" }).focus();
    await page.keyboard.press("Enter");
    const confirm = page.getByRole("dialog", { name: "Delete proxy?" });
    await confirm.getByRole("button", { name: "Delete proxy" }).click();
    await confirm.waitFor({ state: "detached" });
    expect(await page.getByText("203.0.113.60").count()).toBe(0);
    await page.close();
  }, 60_000);

  it("leads from the exchanges tab to the exchanges section", async () => {
    const page = await open("?screen=settings&state=normal&tab=exchanges");
    await page.getByRole("button", { name: "Open Exchanges" }).click();
    await page.waitForURL(/#\/exchanges$/);
    await page.close();
  }, 60_000);
});
