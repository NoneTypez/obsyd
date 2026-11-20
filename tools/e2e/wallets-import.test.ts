import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The key file import (W04) in a real browser, on the stub build: the dialog goes from the choice of the file to
// the report and the deletion, and no reference state of it scrolls the page or sideways at the smallest window.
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

describe("the key file import in Chrome (W04)", () => {
  it("goes from the choice of the file through the import to the report and deletes the file", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: "Import from .txt" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Import keys from .txt" });
    await dialog.getByRole("button", { name: "Choose file…" }).click();
    await dialog.getByText("keys-batch-03.txt").waitFor();
    await dialog.getByRole("button", { name: "Import" }).click();
    const report = page.getByRole("dialog", { name: "Import finished" });
    expect(await report.getByRole("listitem").count()).toBe(3);
    expect(await report.textContent()).toContain("Accepted: 98");
    await report.getByRole("button", { name: "Delete file" }).click();
    await report.waitFor({ state: "detached" });
    await page.close();
  }, 60_000);

  it.each([
    "import-pick",
    "import-selected",
    "import-loading",
    "import-report",
    "import-allrejected",
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (overlay) => {
      const page = await wallets(`state=normal&overlay=${overlay}`, { width: 1200, height: 800 });
      // The dialog enters with a short scale: measure it once its own animation is over (a loaded machine is slow).
      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.getAnimations() ?? []).every(
          (animation) => animation.playState === "finished",
        ),
      );
      const box = await page.getByRole("dialog").boundingBox();
      expect(box?.width).toBe(560);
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
});
