import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The new-run wizard (RN03) in a real browser, on the stub build: no scroll bar of the page and no sideways table
// scroll in any reference state at the smallest window; a whole run started from the runs screen by keyboard, the
// permission opening only with the typed number of targets; the trial of the preview (RN03b) beside the targets.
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

async function open(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?${query}&lang=en`);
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

describe("the new-run wizard in Chrome (RN03)", () => {
  it.each([
    "step=project",
    "step=project&target=nebula",
    "step=targets&target=nebula",
    "step=limits&target=nebula",
    "step=limits&target=nebula&state=empty",
    "step=limits&target=nebula&state=error",
    "step=preview&target=nebula",
    "step=preview&target=nebula&state=loading",
    "step=permit&target=nebula",
    "step=permit&target=nebula&overlay=run-permit",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=run-new&${query}`);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("shows the trial beside the targets and keeps the permission closed while it checks (RN03b)", async () => {
    const page = await open("screen=run-new&step=preview&target=nebula&state=loading");
    const panel = page.getByRole("heading", { name: "Dry run" });
    await expect.poll(() => panel.isVisible()).toBe(true);
    expect(await page.getByText("Checking targets, 32 of 50").isVisible()).toBe(true);
    const go = page.getByRole("button", { name: "Continue to permission" });
    expect(await go.isDisabled()).toBe(true);
    const box = await page.getByRole("progressbar").boundingBox();
    expect(box !== null && box.x + box.width <= 1200).toBe(true);
    await page.close();
    const done = await open("screen=run-new&step=preview&target=nebula");
    await expect.poll(() => done.getByText("49 of 50 targets pass the check").count()).toBe(1);
    expect(await done.getByRole("button", { name: "Continue to permission" }).isDisabled()).toBe(
      false,
    );
    await done.close();
  }, 60_000);

  it("starts a run from the runs screen by keyboard, only with the typed number", async () => {
    const page = await open("screen=runs&state=normal");
    const claims = page.getByRole("article", { name: "Nebula L2 · claim" });
    await expect.poll(() => claims.count()).toBe(1);
    await page.getByRole("button", { name: "New run" }).first().press("Enter");
    await page.getByRole("radio", { name: /Nebula L2/ }).focus();
    await page.keyboard.press("Space");
    const next = page.getByRole("button", { name: "Next" });
    await next.press("Enter");
    await expect.poll(() => page.getByText("Farm 051").count()).toBe(1);
    await next.press("Enter");
    await next.press("Enter");
    await page.getByRole("button", { name: "Continue to permission" }).press("Enter");
    await page.getByRole("button", { name: "Start run" }).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Start the run on 50 targets?" });
    const go = dialog.getByRole("button", { name: "Start run" });
    await dialog.getByRole("textbox").fill("49");
    expect(await go.isDisabled()).toBe(true);
    await dialog.getByRole("textbox").fill("50");
    await go.press("Enter");
    await expect.poll(() => claims.count()).toBe(2);
    await page.close();
  }, 60_000);
});
