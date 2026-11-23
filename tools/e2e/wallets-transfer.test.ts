import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import states from "../../apps/desktop/src/core/stub/states.json" with { type: "json" };
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The menu of the wallets screen and the transfers with an exchange it opens (W09) in a real browser, on the stub
// build: the right click, the «⋯» button, Shift+F10 and the selection bar show one list; the submenus open with
// the arrows and with the pointer; an exchange that cannot take part opens nothing; the dialog takes the wallets
// the menu acted on and the selection stays; no reference state scrolls the page at the smallest window.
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

const wallets = () => open("?screen=wallets&state=normal");
const ONE = [
  ...["Open", "Copy address", "Show key", "Send", "Deposit to exchange"],
  ...["Withdraw from exchange", "Assign to profile…", "Export CSV", "Delete"],
];
const MANY = ONE.slice(4);
const THREE = ["Farm 014 · EVM", "Farm 007 · SOL", "Cold storage · BTC"];

const rowOf = (page: Page, label: string) => page.getByRole("row", { name: new RegExp(label) });
const items = (page: Page) => page.getByRole("menu").first().getByRole("menuitem").allInnerTexts();
const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent ?? "");

/** The box of a row is ticked from the keyboard, as a person would (the input itself is drawn by its label). */
async function tick(page: Page, labels: string[]) {
  for (const label of labels) {
    await rowOf(page, label).getByRole("checkbox").focus();
    await page.keyboard.press("Space");
  }
}

/** Escape closes the open menu; the next step waits until it is gone. */
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect.poll(() => page.getByRole("menu").count()).toBe(0);
}

/** Radix moves the focus on the next tick: press until it stands on the wanted item. */
async function arrowTo(page: Page, key: string, text: string) {
  await expect
    .poll(async () => {
      if (!(await focused(page)).includes(text)) await page.keyboard.press(key);
      return focused(page);
    })
    .toContain(text);
}

describe("the menu of a wallet row in Chrome (W09)", () => {
  it("shows one list on the «⋯» button, the right click and Shift+F10", async () => {
    const page = await wallets();
    const row = rowOf(page, "Farm 022 · EVM");
    await row.getByRole("button", { name: "More actions" }).click();
    expect(await items(page)).toEqual(ONE);
    await closeMenu(page);
    await row.click({ button: "right" });
    expect(await items(page)).toEqual(ONE);
    await closeMenu(page);
    await row.getByRole("button", { name: "Copy address" }).focus();
    await page.keyboard.press("Shift+F10");
    expect(await items(page)).toEqual(ONE);
    await page.close();
  }, 60_000);

  it("opens a submenu with the arrows, a transfer with Enter, and gives the focus back to the row", async () => {
    const page = await wallets();
    const more = rowOf(page, "Farm 022 · EVM").getByRole("button", { name: "More actions" });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => focused(page)).toBe("Open");
    await arrowTo(page, "ArrowDown", "Deposit to exchange");
    await arrowTo(page, "ArrowRight", "Binance");
    await arrowTo(page, "ArrowLeft", "Deposit to exchange");
    await arrowTo(page, "ArrowRight", "Binance");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
    await dialog.getByText("Farm 022 · EVM").waitFor();
    await dialog.getByLabel("Amount").fill("0.05");
    await dialog.getByText("0.05 ETH from each wallet").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label")))
      .toBe("More actions");
    await page.close();
  }, 60_000);

  it("says why an exchange cannot take part and opens nothing on it", async () => {
    const page = await wallets();
    await rowOf(page, "Farm 022 · EVM").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Withdraw from exchange" }).hover();
    const exchanges = page.getByRole("menu", { name: "Exchanges" });
    const okx = exchanges.getByRole("menuitem", { name: /OKX/ });
    await okx.waitFor();
    expect(await okx.innerText()).toContain("Not responding");
    expect(await okx.getAttribute("aria-disabled")).toBe("true");
    await okx.click({ force: true });
    await exchanges.getByRole("menuitem", { name: /BingX/ }).click({ force: true });
    expect(await page.getByRole("dialog").count()).toBe(0);
    await exchanges.getByRole("menuitem", { name: /Binance/ }).click();
    await page.getByRole("dialog", { name: "Withdraw from Binance" }).waitFor();
    await page.close();
  }, 60_000);
});

describe("the menu of a selection in Chrome (W09)", () => {
  it("acts on every selected wallet from a selected row and from the bar, and keeps the selection", async () => {
    const page = await wallets();
    await tick(page, THREE);
    await rowOf(page, "Farm 007 · SOL").click({ button: "right" });
    const menu = page.getByRole("menu").first();
    await menu.getByText("3 wallets").waitFor();
    expect(await items(page)).toEqual(MANY);
    await closeMenu(page);
    const bar = page.getByRole("toolbar", { name: "Selection actions" });
    await bar.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menu").first().getByText("3 wallets").waitFor();
    expect(await items(page)).toEqual(MANY);
    // The menu of the bar opens above it (measured once its entry has ended).
    await page.waitForFunction(() =>
      (document.querySelector('[role="menu"]')?.getAnimations() ?? []).every(
        (animation) => animation.playState === "finished",
      ),
    );
    const box = await page.getByRole("menu").first().boundingBox();
    const button = await bar.getByRole("button", { name: "Actions" }).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(button?.y ?? 0);
    await page.getByRole("menuitem", { name: "Deposit to exchange" }).hover();
    const exchanges = page.getByRole("menu", { name: "Exchanges" });
    await exchanges.getByRole("menuitem").first().waitFor();
    const rows = await exchanges.getByRole("menuitem").allInnerTexts();
    expect(rows.map((row) => row.replace(/\s+/g, " "))).toEqual([
      ...["Binance 1 without address", "Bybit 1 without address", "KuCoin 2 without address"],
      ...["Gate 2 without address", "MX MEXC No deposit address", "OKX"],
      ...["BX BingX Not connected", "HT HTX Not connected"],
    ]);
    await exchanges.getByRole("menuitem", { name: /Binance/ }).click();
    const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
    await dialog.getByText("3 wallets").waitFor();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.waitFor({ state: "detached" });
    await bar.getByText("3 selected").waitFor();
    await page.close();
  }, 60_000);

  it("a right click on a row outside the selection selects it alone", async () => {
    const page = await wallets();
    await tick(page, THREE);
    await rowOf(page, "Farm 022 · EVM").click({ button: "right" });
    expect(await items(page)).toEqual(ONE);
    await page
      .getByRole("toolbar", { name: "Selection actions" })
      .getByText("1 selected")
      .waitFor();
    await page.close();
  }, 60_000);
});

const OURS = states.filter(
  (entry) =>
    entry.screen === "wallets" && (entry.overlay === "wallet-menu" || entry.overlay === "transfer"),
);

describe("the reference states of W09 at 1200×800", () => {
  it("are the 18 states of the task", () => {
    expect(OURS).toHaveLength(18);
  });

  it.each(OURS.map((entry) => [entry.name, entry.query]))(
    "has no page scroll and keeps the menu or the dialog inside the window: %s",
    async (_name, query) => {
      const page = await open(query, { width: 1200, height: 800 });
      await page.waitForFunction(() =>
        [...document.querySelectorAll('[role="dialog"], [role="menu"]')].every((el) =>
          el.getAnimations().every((animation) => animation.playState === "finished"),
        ),
      );
      const seen = await page.evaluate(() => {
        const root = document.documentElement;
        const floating = [...document.querySelectorAll('[role="dialog"], [role="menu"]')];
        const inside = floating.every((el) => {
          const box = el.getBoundingClientRect();
          const fits = box.left >= 0 && box.top >= 0;
          return fits && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
        });
        const scrolls =
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
        return { count: floating.length, inside, scrolls };
      });
      expect(seen.count).toBeGreaterThan(0);
      expect(seen).toMatchObject({ inside: true, scrolls: false });
      await page.close();
    },
    60_000,
  );
});
