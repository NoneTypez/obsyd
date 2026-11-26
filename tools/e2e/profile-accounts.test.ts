import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_PASSWORD } from "../../apps/desktop/src/core/stub/stub-vault.ts";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The dialogs of the profile page (P04) in a real browser, on the stub build: an account is added and its secret is
// shown only after the master password, the profile is deleted back to the list, and no reference state of the
// dialogs scrolls the page or sideways at the smallest window.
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

const STATES = [
  ["overview", "profile-edit"],
  ["overview", "delete-one"],
  ["accounts", "account-add"],
  ["accounts", "account-edit"],
  ["accounts", "secret-reveal"],
  ["accounts", "secret-shown"],
] as const;

describe("the profile page dialogs in Chrome (P04)", () => {
  it("adds an account and shows its secret only after the master password", async () => {
    const page = await open("screen=profile&state=normal&tab=accounts");
    await page.getByRole("button", { name: "Add account" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Login").fill("farm014_alt");
    await dialog.getByLabel("Password or token").fill("fictional-pass-0042");
    await dialog.getByRole("button", { name: "Save account" }).click();
    await dialog.waitFor({ state: "detached" });
    const row = page.getByRole("row", { name: /farm014_alt/ });
    expect(await page.getByText("fictional-pass-0042").count()).toBe(0);
    await row.getByRole("button", { name: "Show" }).click();
    await page.getByLabel("Master password").fill(STUB_PASSWORD);
    await page.getByLabel("Master password").press("Enter");
    await page.getByText("fictional-pass-0042").waitFor();
    await page.getByRole("button", { name: "Close" }).click();
    expect(await page.getByText("fictional-pass-0042").count()).toBe(0);
    await page.close();
  }, 60_000);

  it("deletes the profile after the typed number and goes back to the list", async () => {
    const page = await open("screen=profile&state=normal&tab=overview");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByLabel("Type 1 to confirm").fill("1");
    await page.getByRole("button", { name: "Delete profile" }).click();
    await page.getByRole("navigation", { name: "Groups" }).waitFor();
    expect(page.url()).toMatch(/#\/profiles$/);
    await page.close();
  }, 60_000);

  it.each(STATES)(
    "has no page scroll and nothing sideways at 1200×800: %s %s",
    async (tab, overlay) => {
      const page = await open(`screen=profile&state=normal&tab=${tab}&overlay=${overlay}`, {
        width: 1200,
        height: 800,
      });
      await page.getByRole("dialog").waitFor();
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector("[role=dialog]");
        const box = dialog?.getBoundingClientRect();
        const inside = box
          ? box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth
          : false;
        return [root.scrollWidth > root.clientWidth, root.scrollHeight > root.clientHeight, inside];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );
});
