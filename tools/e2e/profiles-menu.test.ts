import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import states from "../../apps/desktop/src/core/stub/states.json" with { type: "json" };
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The menu of the profiles screen, the transfers of the wallets of the chosen profiles and the export of the
// profiles (P06) in a real browser, on the stub build: the right click, the «⋯» button and Shift+F10 show one
// list; a submenu opens with the arrows and a transfer with Enter; «Edit» opens the page of the profile with its
// edit dialog; the export opens from the toolbar; no reference state scrolls the page at the smallest window.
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

const profiles = () => open("?screen=profiles&state=normal");
const ONE = [
  ...["Open", "Edit", "Move to group…", "Start run", "Export CSV"],
  ...["Deposit to exchange", "Withdraw from exchange", "Delete"],
];

const rowOf = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });
const items = (page: Page) => page.getByRole("menu").first().getByRole("menuitem").allInnerTexts();
const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent ?? "");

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

describe("the menu of a profile row in Chrome (P06)", () => {
  it("shows one list on the «⋯» button, the right click and Shift+F10", async () => {
    const page = await profiles();
    const row = rowOf(page, "Farm 022");
    await row.getByRole("button", { name: "More actions" }).click();
    expect(await items(page)).toEqual(ONE);
    await closeMenu(page);
    await row.click({ button: "right" });
    expect(await items(page)).toEqual(ONE);
    await closeMenu(page);
    await row.getByRole("button", { name: "More actions" }).focus();
    await page.keyboard.press("Shift+F10");
    expect(await items(page)).toEqual(ONE);
    await page.close();
  }, 60_000);

  it("opens a deposit of the wallets of the profile from the keyboard", async () => {
    const page = await profiles();
    await rowOf(page, "Farm 022").getByRole("button", { name: "More actions" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => focused(page)).toBe("Open");
    await arrowTo(page, "ArrowDown", "Deposit to exchange");
    await arrowTo(page, "ArrowRight", "Binance");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Deposit to Binance" });
    await dialog.getByText("2 wallets").waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label")))
      .toBe("More actions");
    await page.close();
  }, 60_000);

  it("«Edit» opens the page of the profile with its edit dialog", async () => {
    const page = await profiles();
    await rowOf(page, "Farm 014").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await page.getByRole("dialog").getByRole("heading", { name: "Edit profile" }).waitFor();
    expect(new URL(page.url()).hash).toContain("/profiles/farm014");
    await page.close();
  }, 60_000);

  it("the toolbar exports every profile", async () => {
    const page = await profiles();
    // The first «Export CSV» is the one of the toolbar; the selection bar follows it.
    await page.getByRole("button", { name: "Export CSV" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Export data" });
    await dialog.getByText(/^All \d+ profiles$/).waitFor();
    await page.close();
  }, 60_000);
});

const OURS = states.filter(
  (entry) =>
    entry.screen === "profiles" &&
    (entry.overlay?.startsWith("profile-export") ||
      entry.overlay === "row-menu" ||
      entry.overlay === "transfer"),
);

describe("the reference states of P06 at 1200×800", () => {
  it("are the 11 states of the task", () => {
    expect(OURS).toHaveLength(11);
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
