import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  STUB_NEW_RECOVERY_KEY,
  STUB_PASSWORD,
} from "../../apps/desktop/src/core/stub/stub-vault.ts";
import { STUB_BUILD } from "../screenshot/run.ts";
import { loadStates } from "../screenshot/select.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The security tab of the settings (S04) in a real browser, on the stub build: no scroll bar of the page in any of
// its six reference states at the smallest window (the backup ones: `settings-backup.test.ts`); the password changed and a new
// recovery key issued with the keyboard.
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
      !/^st-(export|restore)/.test(entry.overlay ?? ""),
  )
  .map((entry) => entry.query);

const SECURITY = "?screen=settings&state=normal&tab=security";
const NEXT = "fictional-other-5678";

async function press(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).first().focus();
  await page.keyboard.press("Enter");
}

describe("the security tab in Chrome (S04)", () => {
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

  it("changes the password with the keyboard", async () => {
    const page = await open(SECURITY);
    await press(page, "Change password");
    const dialog = page.getByRole("dialog", { name: "Change password" });
    await dialog.getByLabel("Current password").fill(STUB_PASSWORD);
    await dialog.getByLabel("New password").fill(NEXT);
    await dialog.getByLabel("Repeat password").fill(NEXT);
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    await page.close();
  });

  it("issues a new recovery key with the keyboard and closes only after it is saved", async () => {
    const page = await open(SECURITY);
    await press(page, "Create new key");
    const dialog = page.getByRole("dialog", { name: "Create a new recovery key" });
    await dialog.getByLabel("Master password").fill(STUB_PASSWORD);
    await page.keyboard.press("Enter");
    const shown = page.getByRole("dialog", { name: "Your new recovery key" });
    await shown.getByText(STUB_NEW_RECOVERY_KEY).waitFor();
    expect(await shown.getByRole("button", { name: "Done" }).isDisabled()).toBe(true);
    await shown.getByRole("checkbox", { name: "I saved the key" }).focus();
    await page.keyboard.press("Space");
    await shown.getByRole("button", { name: "Done" }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    expect(await page.getByText(STUB_NEW_RECOVERY_KEY).count()).toBe(0);
    await page.close();
  });
});
