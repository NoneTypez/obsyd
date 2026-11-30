import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The settings (S01) in a real browser, on the stub build: no scroll bar of the page and no sideways table scroll
// at the smallest window in either language; the language switched with the keyboard; «About» opened from the panel.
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
  await page.goto(`${server.url}/${query}`);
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

const STATES = ["general", "about"].flatMap((tab) =>
  ["en", "ru"].map((lang) => `?screen=settings&state=normal&tab=${tab}&lang=${lang}`),
);

describe("the settings in Chrome (S01)", () => {
  it.each(STATES)(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("switches the whole window to Russian with the keyboard", async () => {
    const page = await open("?screen=settings&state=normal&tab=general&lang=en");
    await page.getByRole("button", { name: "RU" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { level: 2, name: "Общие" }).waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Настройки");
    expect(await page.getByRole("button", { name: "RU" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("ru");
    await page.close();
  }, 60_000);

  it("opens «About» from the panel with the keyboard", async () => {
    const page = await open("?screen=settings&state=normal&tab=general&lang=en");
    const nav = page.getByRole("navigation", { name: "Settings sections" });
    await nav.getByRole("button", { name: "About" }).focus();
    await page.keyboard.press("Enter");
    await page.getByText("0.1.0").waitFor();
    expect(page.url()).toContain("#/settings/about");
    await page.close();
  }, 60_000);
});
