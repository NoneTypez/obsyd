import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The keyboard and focus checks of the reference (Дизайн/05-Взаимодействия.md §7, tools/p2/a11y.mjs) that no other
// e2e test runs in Chrome (Z02): the focus trap with real Tab presses, Escape in a submenu, the account menu and
// the rights cell, the limit order, a toast, the rail mark and the row menu at the pointer.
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${server.url}/${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  return page;
}

const inDialog = (page: Page) =>
  page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null);

describe("keyboard and focus in Chrome (§7, Z02)", () => {
  it("keeps the focus inside a modal dialog over twelve Tabs and a Shift+Tab", async () => {
    const page = await open("?screen=profiles&state=selected&overlay=delete-many");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      expect(await inDialog(page), `Tab ${i + 1}`).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await inDialog(page)).toBe(true);
    await page.close();
  });

  it("closes an open submenu with Escape and keeps the menu", async () => {
    const page = await open(
      "?screen=wallets&state=selected&overlay=wallet-menu&target=w1&sel=w0%2Cw1%2Cw2&sub=deposit",
    );
    await expect.poll(() => page.locator('[role="menu"]').count()).toBe(2);
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator('[role="menu"]').count()).toBe(1);
    await page.close();
  });

  it("keeps three items in the account menu, none about rights; the rights cell opens the rights", async () => {
    const menu = await open(
      "?screen=exchange&state=normal&overlay=acc-menu&target=a1&tab=accounts",
    );
    const items = menu.locator('[role="menu"] [role="menuitem"]');
    expect(await items.count()).toBe(3);
    expect((await menu.locator('[role="menu"]').innerText()).toLowerCase()).not.toContain("right");
    await menu.close();
    const page = await open("?screen=exchange&state=normal&tab=accounts");
    await page.getByRole("button", { name: "Show key rights of Main account" }).click();
    expect(await page.getByRole("dialog").innerText()).toContain("Withdraw");
    await page.close();
  });

  it("opens the limit order with its price on", async () => {
    const page = await open("?screen=exchange&state=normal&overlay=order-limit&tab=spot");
    expect(await page.getByRole("dialog").getByLabel("Price").isEnabled()).toBe(true);
    await page.close();
  });

  it("leaves the focus where it was when a toast shows", async () => {
    const page = await open("?screen=runs&state=normal&overlay=run-toasts");
    await expect.poll(() => page.locator('[role="status"]').count()).toBeGreaterThan(0);
    expect(
      await page.evaluate(() => document.activeElement?.closest('[role="status"]') ?? null),
    ).toBeNull();
    await page.close();
  });

  it("draws the rail mark named OBSYD, not as a control, at 28 px or more", async () => {
    const page = await open("?screen=dashboard&state=normal");
    const mark = page.getByRole("navigation").getByRole("img", { name: "OBSYD" });
    const box = await mark.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(28);
    expect(await mark.evaluate((el) => el.closest("a, button, [tabindex]") === null)).toBe(true);
    await page.close();
  });

  it("opens the row menu at the pointer on a right click", async () => {
    const page = await open("?screen=wallets&state=normal");
    const row = page.locator("tbody tr").nth(3);
    const box = await row.boundingBox();
    const x = Math.round((box?.x ?? 0) + 400);
    const y = Math.round((box?.y ?? 0) + (box?.height ?? 0) / 2);
    await page.mouse.click(x, y, { button: "right" });
    const menu = page.locator('[role="menu"]');
    await menu.waitFor();
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    const at = await menu.boundingBox();
    expect(Math.abs((at?.x ?? 0) - x)).toBeLessThanOrEqual(8);
    expect(Math.abs((at?.y ?? 0) - y)).toBeLessThanOrEqual(8);
    await page.close();
  });
});
