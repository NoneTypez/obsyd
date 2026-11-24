import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import states from "../../apps/desktop/src/core/stub/states.json" with { type: "json" };
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The batch (B01) in a real browser, on the stub build: the transfer dialog of the wallets screen leads to the
// preview with its own transfer; the dry run, the typed number and «Send» start the queue; «Cancel batch» stops it,
// «Resume» asks for the number of what is left and finishes it; «Back» from the preview returns to the wallets; no
// reference state of the batch scrolls the page at the smallest window.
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
  await page.goto(`${server.url}/${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const THREE = ["Farm 014 · EVM", "Farm 022 · EVM", "Farm 009 · EVM"];
const rowOf = (page: Page, label: string) => page.getByRole("row", { name: new RegExp(label) });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** The wallets of the menu go to Binance in the transfer dialog, and «Review transfers» opens their batch. */
async function reviewFromDialog(page: Page) {
  for (const label of THREE) {
    await rowOf(page, label).getByRole("checkbox").focus();
    await page.keyboard.press("Space");
  }
  const bar = page.getByRole("toolbar", { name: "Selection actions" });
  await bar.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: "Deposit to exchange" }).hover();
  await page
    .getByRole("menu", { name: "Exchanges" })
    .getByRole("menuitem", { name: /Binance/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
  await dialog.getByLabel("Amount").fill("0.05");
  await dialog.getByRole("button", { name: "Review transfers" }).click();
  await dialog.waitFor({ state: "detached" });
  await page.waitForURL(/#\/wallets\/batch/);
}

/** Opens the confirmation, types the number its title asks for and sends; returns that number. */
async function confirm(page: Page, opener: string | RegExp): Promise<number> {
  await button(page, opener).click();
  const dialog = page.getByRole("dialog");
  const title = await dialog.getByRole("heading").first().innerText();
  const count = Number(/\d+/.exec(title)?.[0]);
  expect(count).toBeGreaterThan(0);
  const send = dialog.getByRole("button", { name: "Send", exact: true });
  expect(await send.isDisabled()).toBe(true);
  await dialog.getByLabel("Type the number of transactions to confirm").fill(String(count + 1));
  expect(await send.isDisabled()).toBe(true);
  await dialog.getByLabel("Type the number of transactions to confirm").fill(String(count));
  await send.click();
  await dialog.waitFor({ state: "detached" });
  return count;
}

describe("the batch in Chrome (B01)", () => {
  it("goes from the transfer dialog through the dry run to the queue, cancels it and resumes it", async () => {
    const page = await open("?screen=wallets&state=normal");
    await reviewFromDialog(page);
    await page.getByText("Farm 022 · EVM").first().waitFor();
    await button(page, "Run dry run").click();
    await page.getByText(/^Dry run: \d+ of \d+ operations? passed\.$/).waitFor();
    const sent = await confirm(page, /Confirm and send/);
    await button(page, "Cancel batch").click();
    await button(page, "Resume").waitFor();
    const left = await confirm(page, "Resume");
    expect(left).toBeLessThanOrEqual(sent);
    await page.getByText("All operations are confirmed.").waitFor();
    await button(page, "Close").click();
    await page.waitForURL(/#\/wallets$/);
    await page.close();
  }, 60_000);

  it("«Back» from the preview returns to the wallets without the dialog", async () => {
    const page = await open("?screen=wallets&state=normal");
    await reviewFromDialog(page);
    await button(page, "Run dry run").waitFor();
    await button(page, "Back").click();
    await page.waitForURL(/#\/wallets$/);
    expect(await page.getByRole("dialog").count()).toBe(0);
    await page.close();
  }, 60_000);

  it("«Batch send» of the selection bar opens the setup with the chosen wallets", async () => {
    const page = await open("?screen=wallets&state=normal");
    await rowOf(page, "Farm 014 · EVM").getByRole("checkbox").focus();
    await page.keyboard.press("Space");
    await page
      .getByRole("toolbar", { name: "Selection actions" })
      .getByRole("button", { name: "Batch send" })
      .click();
    await page.waitForURL(/#\/wallets\/batch/);
    await button(page, "Preview").waitFor();
    await page.close();
  }, 60_000);
});

const OURS = states.filter((entry) => entry.screen === "batch");

describe("the reference states of B01 at 1200×800", () => {
  it("are the 13 states of the task", () => {
    expect(OURS).toHaveLength(13);
  });

  it.each(OURS.map((entry) => [entry.name, entry.query]))(
    "has no page scroll and keeps the dialog inside the window: %s",
    async (_name, query) => {
      const page = await open(query, { width: 1200, height: 800 });
      await page.waitForFunction(() =>
        [...document.querySelectorAll('[role="dialog"]')].every((el) =>
          el.getAnimations().every((animation) => animation.playState === "finished"),
        ),
      );
      const seen = await page.evaluate(() => {
        const root = document.documentElement;
        const inside = [...document.querySelectorAll('[role="dialog"]')].every((el) => {
          const box = el.getBoundingClientRect();
          const fits = box.left >= 0 && box.top >= 0;
          return fits && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
        });
        const scrolls =
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
        return { inside, scrolls };
      });
      expect(seen).toEqual({ inside: true, scrolls: false });
      await page.close();
    },
    60_000,
  );
});
