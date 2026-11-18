import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildStub, STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of restoring from a backup (A03), on the stub build: the file the core picks, the backup
// password, the progress, the result, and the five reference states at the smallest window.
const BACKUP_PASSWORD = "harbor-lamp-42-silent";
const STATES = [
  "restore-backup&state=normal",
  "restore-backup&state=selected",
  "restore-backup&state=wrong",
  "restore-backup&state=loading",
  "restore-backup&state=done",
];

let server: StaticServer;
let browser: Browser;

beforeAll(async () => {
  buildStub();
  server = await serveDirectory(STUB_BUILD);
  browser = await chromium.launch({ channel: "chrome", headless: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const hash = (page: Page) => new URL(page.url()).hash;

describe("welcome → restore → shell", () => {
  it("restores with the keyboard and the password of the backup, and opens the shell", async () => {
    const page = await open("welcome&state=normal");
    await page.getByRole("button", { name: "Restore from backup" }).click();
    expect(hash(page)).toBe("#/access/restore-backup");
    await page.getByRole("button", { name: "Choose file…" }).click();
    await page.getByText("obsyd-backup-2026-11-10").waitFor();
    await page.getByLabel("Backup password").fill("harbor-lamp-41");
    await page.getByLabel("Backup password").press("Enter");
    await page.getByText("Wrong password or damaged file.").waitFor();
    expect(hash(page)).toBe("#/access/restore-backup");
    await page.getByLabel("Backup password").fill(BACKUP_PASSWORD);
    await page.getByLabel("Backup password").press("Enter");
    await page.getByRole("heading", { name: "Vault restored" }).waitFor();
    await page.getByText("112").waitFor();
    await page.getByRole("button", { name: "Open OBSYD" }).press("Enter");
    await page.getByRole("navigation", { name: "Main sections" }).waitFor();
    expect(hash(page)).toBe("#/dashboard");
    expect(await page.content()).not.toContain(BACKUP_PASSWORD);
    await page.close();
  }, 60_000);
});

describe("the states at 1200x800", () => {
  it.each(STATES)("shows %s without a scrollbar or page scroll", async (query) => {
    const page = await open(query, { width: 1200, height: 800 });
    const overflow = await page.evaluate(() => {
      const root = document.documentElement;
      return {
        horizontal: root.scrollWidth - root.clientWidth,
        vertical: root.scrollHeight - root.clientHeight,
      };
    });
    expect(overflow).toEqual({ horizontal: 0, vertical: 0 });
    await page.close();
  });
});
