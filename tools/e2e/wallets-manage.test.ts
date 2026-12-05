import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// Assign, delete, «Show key» and the network filter (W05) in a real browser, on the stub build: the keyboard reaches
// the network menu, the key shows for the stub password and leaves the page on «Close», and no reference state
// scrolls the page or sideways at the smallest window.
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

async function wallets(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=wallets&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

describe("assign, delete, show key and the network filter in Chrome (W05)", () => {
  it("opens the network menu from the keyboard and filters the list", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: "All networks" }).focus();
    await page.keyboard.press("Enter");
    // Radix moves the focus into the menu on the next tick.
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("role")))
      .toBe("menuitemradio");
    const focused = () => page.evaluate(() => document.activeElement?.textContent);
    await expect
      .poll(async () => {
        await page.keyboard.press("End");
        return focused();
      })
      .toBe("SUI");
    await page.keyboard.press("Enter");
    // The header and the two SUI wallets of the demo.
    await expect.poll(() => page.getByRole("row").count()).toBe(3);
    await page.close();
  }, 60_000);

  it("shows the key for the stub password and drops it on «Close»", async () => {
    const page = await wallets("state=normal");
    const row = page.getByRole("row", { name: /Farm 014 · EVM/ });
    await row.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Show key" }).click();
    const dialog = page.getByRole("dialog", { name: "Show private key" });
    await dialog.getByLabel("Master password").fill("fictional-pass-1234");
    await page.keyboard.press("Enter");
    await dialog.getByText("Hidden again in 30 s").waitFor();
    await dialog.getByRole("button", { name: "Close" }).click();
    await dialog.waitFor({ state: "detached" });
    expect(await page.content()).not.toContain("e3b0c442");
    await page.close();
  }, 60_000);

  it.each([
    ["selected", "assign"],
    ["selected", "assign-error"],
    ["normal", "key-reveal"],
    ["normal", "key-shown"],
    ["selected", "delete-wallets"],
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s %s",
    async (state, overlay) => {
      const page = await wallets(`state=${state}&overlay=${overlay}`, {
        width: 1200,
        height: 800,
      });
      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.getAnimations() ?? []).every(
          (animation) =>
            animation.playState === "finished" ||
            (animation as CSSAnimation).animationName.includes("drain"),
        ),
      );
      const box = await page.getByRole("dialog").boundingBox();
      expect(box?.width).toBe(440);
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const inside = [...(dialog?.querySelectorAll("*") ?? [])].some(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
        );
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : false;
        return [
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
          inside,
          fits,
        ];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );

  it("keeps the network menu inside the window at 1200×800", async () => {
    const page = await wallets("state=normal&overlay=net-filter", { width: 1200, height: 800 });
    // Measure after the entry animation: while it runs the menu is scaled below its width.
    await page.evaluate(() =>
      Promise.all(
        (document.querySelector('[role="menu"]')?.getAnimations() ?? []).map((a) => a.finished),
      ),
    );
    const menu = await page.getByRole("menu").boundingBox();
    expect(menu?.width).toBe(232);
    expect((menu?.y ?? 0) + (menu?.height ?? 0)).toBeLessThanOrEqual(800);
    await page.close();
  }, 60_000);
});
