import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  STUB_BACKUP_PASSWORD,
  STUB_PASSWORD,
} from "../../apps/desktop/src/core/stub/stub-vault.ts";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The backup of the settings (S05) in a real browser, on the stub build: no scroll bar of the page in any of its six
// reference states at the smallest window; an export and a restore over the vault done with the keyboard.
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(`${server.url}/${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
  });

const QUERIES = loadStates()
  .filter(
    (entry) =>
      entry.screen === "settings" &&
      entry.tab === "security" &&
      /^st-(export|restore)/.test(entry.overlay ?? ""),
  )
  .map((entry) => entry.query);

const SECURITY = "?screen=settings&state=normal&tab=security";

async function press(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).first().focus();
  await page.keyboard.press("Enter");
}

describe("the backup of the settings in Chrome (S05)", () => {
  it("covers the six reference states of the task", () => {
    expect(QUERIES).toHaveLength(6);
  });

  it.each(QUERIES)(
    "has no page scroll at 1200×800: %s",
    async (query) => {
      const page = await open(query);
      expect(await pageScrolls(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("exports a backup with the keyboard", async () => {
    const page = await open(SECURITY);
    await press(page, "Export backup");
    const dialog = page.getByRole("dialog", { name: "Export backup" });
    await dialog.getByLabel("Master password").fill(STUB_PASSWORD);
    await page.keyboard.press("Enter");
    await page.getByText("Backup saved").waitFor();
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    await page.close();
  });

  it("restores over the vault only after the word, with the keyboard", async () => {
    const page = await open(SECURITY);
    await press(page, "Restore from backup");
    const dialog = page.getByRole("dialog", { name: "Restore from backup" });
    await dialog.getByLabel("Backup password").fill(STUB_BACKUP_PASSWORD);
    const restore = dialog.getByRole("button", { name: "Restore and replace" });
    expect(await restore.isDisabled()).toBe(true);
    await dialog.getByLabel("Type REPLACE to confirm").fill("REPLACE");
    await restore.focus();
    await page.keyboard.press("Enter");
    await page.getByText("Backup restored").waitFor();
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    await page.close();
  });
});
