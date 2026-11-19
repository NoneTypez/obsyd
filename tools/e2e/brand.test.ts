import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of the brand page (C07) on the stub build, after the reference check "brand preview"
// (tools/p2/a11y.mjs): unique ids, named marks, hidden specimens, and the smallest window without scrollbars.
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

async function open(lang: "en" | "ru", viewport = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport });
  await page.goto(`${server.url}/?screen=brand&state=normal&lang=${lang}`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

describe("the brand preview", () => {
  it.each(["en", "ru"] as const)(
    "keeps svg ids unique and names every mark that is an image (%s)",
    async (lang) => {
      const page = await open(lang);
      const marks = await page.evaluate(() => {
        const ids = [...document.querySelectorAll("svg [id]")].map((node) => node.id);
        const images = [...document.querySelectorAll('[role="img"]')];
        return {
          duplicateIds: ids.length - new Set(ids).size,
          ids: ids.length,
          unnamed: images.filter((node) => !node.getAttribute("aria-label")).length,
          named: images.length,
          hidden: document.querySelectorAll('svg[aria-hidden="true"]').length,
        };
      });
      expect(marks.duplicateIds).toBe(0);
      expect(marks.ids).toBeGreaterThan(0);
      expect(marks.unnamed).toBe(0);
      // The rail mark, two symbols, four wordmarks and six lockups.
      expect(marks.named).toBe(13);
      expect(marks.hidden).toBeGreaterThan(10);
      await page.close();
    },
  );

  it("fits 1200x800 without a page scroll; only the card scrolls", async () => {
    const page = await open("en", { width: 1200, height: 800 });
    const fit = await page.evaluate(() => {
      const root = document.documentElement;
      const body = document.querySelector("main section > div") as HTMLElement;
      return {
        page: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight],
        sideways: body.scrollWidth - body.clientWidth,
        scrolls: body.scrollHeight > body.clientHeight,
      };
    });
    expect(fit).toEqual({ page: [0, 0], sideways: 0, scrolls: true });
    await page.close();
  });
});
