import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildStub, STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of the application shell in a real browser (Chrome), on the stub build.
const SECTIONS = [
  "dashboard",
  "profiles",
  "wallets",
  "exchanges",
  "projects",
  "runs",
  "plugins",
  "log",
  "settings",
];
const TITLES = [
  "Dashboard",
  "Profiles",
  "Wallets",
  "Exchanges",
  "Projects",
  "Runs",
  "Plugins",
  "Log",
  "Settings",
];

let server: StaticServer;
let browser: Browser;

beforeAll(async () => {
  buildStub();
  server = await serveDirectory(STUB_BUILD);
  browser = await chromium.launch({ channel: "chrome", headless: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(
  size: { width: number; height: number },
  query = "?screen=kit&state=normal&lang=en",
): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/${query}`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  // __ready can be set before the lazy page draws the rail; wait for all nine links with their icons.
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll("nav a").length === count &&
      document.querySelectorAll("nav a svg").length === count,
    SECTIONS.length,
  );
  await page.evaluate(() => document.fonts.ready);
  return page;
}

describe("the shell in Chrome", () => {
  it("opens all nine sections from the keyboard with Tab and Enter", async () => {
    // Not the kit board: its dashboard carries the reference title "Shell components" (C06).
    const page = await open({ width: 1440, height: 900 }, "?screen=dashboard&state=normal&lang=en");
    for (const [index, id] of SECTIONS.entries()) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
      expect(focused).toBe(TITLES[index]);
      await page.keyboard.press("Enter");
      await page.waitForFunction((hash) => window.location.hash === hash, `#/${id}`);
      await page.waitForFunction(
        (title) => document.querySelector("h1")?.textContent === title,
        TITLES[index],
      );
    }
    await page.close();
  }, 60_000);

  it("gives every rail icon an accessible name", async () => {
    const page = await open({ width: 1440, height: 900 });
    const names = await page
      .locator("nav a")
      .evaluateAll((links) => links.map((a) => a.getAttribute("aria-label")));
    expect(names).toEqual(TITLES);
    await page.close();
  });

  it("draws the rail icons at the size of the --icon-size-rail token", async () => {
    const page = await open({ width: 1440, height: 900 });
    const sizes = await page.locator("nav a svg").evaluateAll((icons) => {
      const token = getComputedStyle(document.documentElement)
        .getPropertyValue("--icon-size-rail")
        .trim();
      return { token, drawn: icons.map((icon) => getComputedStyle(icon).width) };
    });
    expect(sizes.token).toBe("22px");
    expect(new Set(sizes.drawn)).toEqual(new Set([sizes.token]));
    await page.close();
  });
});

describe("the shell layout and tooltip in Chrome", () => {
  it("shows no scrollbar and does not scroll the page at 1200x800", async () => {
    const page = await open({ width: 1200, height: 800 });
    const metrics = await page.evaluate(() => {
      const root = document.documentElement;
      return {
        horizontal: root.scrollWidth - root.clientWidth,
        vertical: root.scrollHeight - root.clientHeight,
        bodyScroll: document.body.scrollWidth - document.body.clientWidth,
      };
    });
    expect(metrics).toEqual({ horizontal: 0, vertical: 0, bodyScroll: 0 });
    await page.close();
  });

  it("shows the rail tooltip only after the --dur-delay token (280 ms)", async () => {
    const page = await open({ width: 1440, height: 900 });
    await page.mouse.move(700, 400);
    const link = page.getByRole("link", { name: "Runs" });
    const box = await link.boundingBox();
    if (!box) throw new Error("the Runs link has no box");
    const started = Date.now();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('[role="tooltip"]');
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(270);
    expect(elapsed).toBeLessThan(1500);
    await page.close();
  });
});
