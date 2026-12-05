import { type Browser, type BrowserContext, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// Screen transitions of the reference (§7, tools/p2/a11y.mjs 11) in Chrome (Z02): a change of screen enters softly
// once; the first render, sorting and an overlay do not animate the page; Back does; reduced motion turns it off.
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

async function open(context: BrowserContext, query: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${server.url}/${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

/** Durations of the screen-entry animations running on the page body. */
const entries = (page: Page) =>
  page.evaluate(() =>
    (document.querySelector("main")?.getAnimations() ?? [])
      // `both` keeps a finished entry in the list: only one that runs counts.
      .filter((a) => a.playState === "running")
      .filter((a) => (a as CSSAnimation).animationName?.includes("screen-in") ?? false)
      .map((a) => Number(a.effect?.getTiming().duration ?? 0)),
  );

const settle = (page: Page) =>
  page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));

describe("screen transitions in Chrome (§7, Z02)", () => {
  it("enters a new screen softly, and nothing else animates the page", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await open(context, "?screen=dashboard&state=normal");
    expect(await entries(page)).toEqual([]);
    await page.getByRole("navigation").getByRole("link", { name: "Profiles" }).click();
    await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
    const moved = await entries(page);
    expect(moved).toHaveLength(1);
    expect(moved[0]).toBeGreaterThan(100);
    await settle(page);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.querySelector("main") as Element).opacity,
      ),
    ).toBe("1");
    await page.locator("thead button").first().click();
    expect(await entries(page)).toEqual([]);
    await page.getByRole("button", { name: "New profile" }).click();
    await page.getByRole("dialog").waitFor();
    expect(await entries(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.goBack();
    await page.waitForFunction(() => location.hash.includes("dashboard"));
    expect(await entries(page)).toHaveLength(1);
    await context.close();
  }, 60_000);

  it("runs every animation in no time under reduced motion: screen, dialog, menu", async () => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await open(context, "?screen=dashboard&state=normal");
    const longest = () =>
      page.evaluate(() =>
        Math.max(
          0,
          ...document.getAnimations().map((a) => Number(a.effect?.getTiming().duration ?? 0)),
        ),
      );
    await page.getByRole("navigation").getByRole("link", { name: "Profiles" }).click();
    expect(await longest()).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "New profile" }).click();
    expect(await longest()).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: /More actions|Actions/ })
      .first()
      .click();
    expect(await longest()).toBeLessThanOrEqual(1);
    await context.close();
  }, 60_000);
});
