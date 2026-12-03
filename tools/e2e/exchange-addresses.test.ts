import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The deposit addresses tab of an exchange card (E05) in a real browser, on the stub build: from the balances tab
// with the keyboard, «Without address», an address taken by another wallet refused, the CSV report; no reference
// state of the tab scrolls the page or sideways at 1200×800, and every dialog stays inside the window.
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

async function open(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

describe("the deposit addresses tab in Chrome (E05)", () => {
  it("reaches the addresses from the balances tab with the keyboard and filters them", async () => {
    const page = await open("screen=exchange&state=normal&tab=balances");
    await page.getByRole("tab", { name: "Balances" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await row(page, "Farm 014 · EVM").first().waitFor();
    expect(new URL(page.url()).hash).toBe("#/exchanges/binance/addresses");
    await page.getByRole("button", { name: "Without address", exact: true }).click();
    await row(page, "Farm 014 · EVM").first().waitFor({ state: "detached" });
    await row(page, "Pool 0413").waitFor();
    await page.close();
  }, 60_000);

  it("refuses an address of another wallet and reports a CSV import", async () => {
    const page = await open("screen=exchange&state=normal&tab=addresses");
    await page.getByRole("button", { name: "Set address" }).click();
    const dialog = page.getByRole("dialog", { name: "Deposit address of a wallet" });
    await dialog.getByLabel("Deposit address").fill("0x9a03…f5c8");
    await dialog.getByRole("button", { name: "Save" }).click();
    await dialog.getByText(/already bound to Farm 007 · EVM/).waitFor();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Import CSV" }).click();
    await page.getByRole("button", { name: "Choose file…" }).click();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("dialog", { name: "Import report" }).getByText("Accepted: 41").waitFor();
    await page.close();
  }, 60_000);

  it.each([
    ...[
      "state=normal",
      "state=loading",
      "state=empty",
      "state=error",
      "state=offline",
      "state=many",
    ],
    ...["state=long", "state=selected", "state=missing", "state=normal&ex=kucoin"],
    ...["state=normal&sort=asc&by=wallet", "state=selected&sort=desc&by=wallet"],
    ...[
      "addr-edit",
      "addr-edit-dup",
      "csv-pick",
      "csv-report",
      "csv-allrejected",
      "pull-loading",
    ].map((o) => `state=normal&overlay=${o}`),
    ...[
      "state=normal&overlay=pull-partial",
      "state=normal&overlay=skipped",
      "state=normal&overlay=addr-menu&target=d0",
    ],
    ...["state=selected&overlay=addr-clear", "state=normal&ex=kucoin&overlay=pull-unsupported"],
  ])(
    "has no page scroll, nothing sideways and every overlay in the window at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=exchange&tab=addresses&${query}`, {
        width: 1200,
        height: 800,
      });
      // A drawer slides in from the right: measured mid-slide its edge is still outside the window.
      await page.waitForFunction(() =>
        [...document.querySelectorAll('[role="dialog"], [role="menu"]')].every((node) =>
          node.getAnimations().every((animation) => animation.playState === "finished"),
        ),
      );
      const found = await page.evaluate(() => {
        const root = document.documentElement;
        const table = document.querySelector("table")?.parentElement;
        const sideways = table ? table.scrollWidth > table.clientWidth : false;
        const scrolls =
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
        const outside = [...document.querySelectorAll('[role="dialog"], [role="menu"]')].some(
          (node) => {
            const box = node.getBoundingClientRect();
            return (
              box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight
            );
          },
        );
        return [scrolls, sideways, outside];
      });
      expect(found).toEqual([false, false, false]);
      await page.close();
    },
    60_000,
  );
});
