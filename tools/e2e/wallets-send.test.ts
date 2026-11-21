import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// «Send» (W07) in a real browser, on the stub build: the panel of a wallet opens it, the keyboard fills it, the
// stub core quotes the fee and takes the transfer; no reference state scrolls the page or sideways at 1200×800.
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

describe("a single transfer in Chrome (W07)", () => {
  it("sends from the panel of a wallet with the keyboard and shows the hash", async () => {
    const page = await wallets("state=normal");
    await page.getByRole("button", { name: "Farm 014 · EVM" }).click();
    const panel = page.getByRole("dialog", { name: "Farm 014 · EVM" });
    await panel.getByRole("button", { name: "Send" }).click();
    const dialog = page.getByRole("dialog", { name: "Send" });
    await dialog.getByRole("button", { name: "ETH" }).waitFor();
    await dialog.getByLabel("Recipient address").fill("0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8");
    await dialog.getByLabel("Amount").fill("0.40");
    await dialog.getByText("0.0004 ETH · $1.37").waitFor();
    await dialog.getByText("0.4004 ETH").waitFor();
    await page.keyboard.press("Enter");
    const done = page.getByRole("dialog", { name: "Transaction sent" });
    await done.getByText("0x9c4e…71ab").waitFor();
    await done.getByText("0.40 ETH").waitFor();
    const focused = () => page.evaluate(() => document.activeElement?.textContent ?? "");
    await expect.poll(focused).toBe("Close");
    await page.keyboard.press("Escape");
    await done.waitFor({ state: "detached" });
    await expect.poll(focused).toBe("Send");
    await page.close();
  }, 60_000);

  it.each(["send", "send-error", "send-signing", "send-done"])(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (overlay) => {
      const page = await wallets(`state=normal&overlay=${overlay}`, { width: 1200, height: 800 });
      await page.waitForFunction(() =>
        (document.querySelector('[role="dialog"]')?.getAnimations() ?? []).every(
          (animation) => animation.playState === "finished" || animation.playState === "running",
        ),
      );
      const box = await page.getByRole("dialog").boundingBox();
      expect(box?.width).toBe(overlay === "send-done" ? 440 : 560);
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : false;
        return [root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight, fits];
      });
      expect(scrolls).toEqual([false, true]);
      await page.close();
    },
    60_000,
  );
});
