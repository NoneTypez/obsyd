import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The found tokens of the wallet panel (W11, ADR 0103; our own states, no reference) in a real browser on the stub
// build: a hidden token is shown and an added one is taken from the keyboard alone, and no state scrolls the page
// or sideways at 1200×800.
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

async function wallets(overlay: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=wallets&state=normal&overlay=${overlay}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const PANEL = "Farm 014 · EVM";

describe("the found tokens of the wallet panel in Chrome (W11)", () => {
  it("shows a hidden token from the keyboard and puts it back into the table", async () => {
    const page = await wallets("wallet-panel-hidden");
    const list = page.getByRole("dialog", { name: "Hidden tokens" });
    await list.getByRole("switch", { name: "Show LOOT" }).focus();
    await page.keyboard.press("Space");
    await list.getByRole("switch", { name: "Show LOOT" }).waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    const panel = page.getByRole("dialog", { name: PANEL });
    await panel.getByRole("cell", { name: /LOOT/ }).waitFor();
    expect(await panel.getByRole("button", { name: "Hidden tokens: 1" }).count()).toBe(1);
    await page.close();
  }, 60_000);

  it("adds a token by its contract from the keyboard", async () => {
    const page = await wallets("wallet-panel-add");
    const dialog = page.getByRole("dialog", { name: "Add token by contract" });
    await dialog.getByLabel("Token contract").focus();
    await page.keyboard.type(`0x${"4".repeat(40)}`);
    await page.keyboard.press("Enter");
    await dialog.getByText("FICT added. Its balance shows after the refresh.").waitFor();
    await page.close();
  }, 60_000);

  it.each([
    "wallet-panel-hidden",
    "wallet-panel-token-menu",
    "wallet-panel-add",
    "wallet-panel-add-error",
    "wallet-panel-add-ok",
  ])(
    "has no page scroll and no sideways scroll at 1200×800: %s",
    async (overlay) => {
      const page = await wallets(overlay, { width: 1200, height: 800 });
      await page.waitForFunction(() =>
        [...document.querySelectorAll('[role="dialog"], [role="menu"]')].every((el) =>
          el.getAnimations().every((animation) => animation.playState === "finished"),
        ),
      );
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const layers = [...document.querySelectorAll('[role="dialog"], [role="menu"]')];
        const inside = layers.some((layer) =>
          [layer, ...layer.querySelectorAll("*")].some(
            (el) =>
              el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
          ),
        );
        const out = layers.some((layer) => {
          const box = layer.getBoundingClientRect();
          return box.right > window.innerWidth || box.bottom > window.innerHeight;
        });
        return [
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
          inside,
          out,
        ];
      });
      expect(scrolls).toEqual([false, false, false]);
      await page.close();
    },
    60_000,
  );
});
