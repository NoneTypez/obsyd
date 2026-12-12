import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The updates (U01) in a real browser, on the stub build: the banner of a found version over a page, «Later» by
// keyboard, the version row of the general settings, and no page scroll at the smallest window in either language.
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

const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
  });

describe("the updates in Chrome (U01)", () => {
  it("draws no banner on a reference screen, where the stub knows no newer version", async () => {
    const page = await open("?screen=wallets&state=normal&lang=en");
    expect(await page.getByText(/is available/).count()).toBe(0);
    await page.close();
  });

  it.each(["en", "ru"])(
    "offers a found version over the page and hides it on «Later» by keyboard: %s",
    async (lang) => {
      const page = await open(`?screen=wallets&state=normal&overlay=update-available&lang=${lang}`);
      const text = lang === "en" ? "OBSYD 0.2.0 is available." : "Доступна версия OBSYD 0.2.0.";
      await page.getByText(text).waitFor();
      expect(await pageScrolls(page)).toBe(false);
      await page.getByRole("button", { name: lang === "en" ? "Later" : "Позже" }).focus();
      await page.keyboard.press("Enter");
      expect(await page.getByText(text).count()).toBe(0);
      await page.close();
    },
    60_000,
  );

  it.each(["update-available", "update-installing", "update-failed"])(
    "shows the version row of the general settings without a page scroll: %s",
    async (overlay) => {
      for (const lang of ["en", "ru"]) {
        const page = await open(
          `?screen=settings&state=normal&tab=general&overlay=${overlay}&lang=${lang}`,
        );
        await page.getByText(lang === "en" ? "Version" : "Версия", { exact: true }).waitFor();
        expect(await pageScrolls(page)).toBe(false);
        await page.close();
      }
    },
    60_000,
  );

  it("tells the refusal of a running run under «Update»", async () => {
    const page = await open(
      "?screen=settings&state=normal&tab=general&overlay=update-runs&lang=en",
    );
    await page.getByRole("button", { name: "Update" }).click();
    await page.getByText("Wait until the runs finish: an update restarts OBSYD.").waitFor();
    await page.close();
  });
});
