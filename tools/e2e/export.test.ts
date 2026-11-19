import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import states from "../../apps/desktop/src/core/stub/states.json" with { type: "json" };
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of the export dialog (C08) on the stub build: the whole way by keyboard, and the 21 reference
// states at the smallest window.
const SMALL = { width: 1200, height: 800 };
const EXPORT_STATES = states
  .filter((entry) => /^(wallets|profiles|settings-data)/.test(entry.name))
  .filter((entry) => /(^|-)export/.test(entry.overlay ?? ""))
  .map((entry) => [entry.name, entry.query] as const);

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

async function open(path: string): Promise<Page> {
  const page = await browser.newPage({ viewport: SMALL });
  await page.goto(`${server.url}/${path}`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

describe("the export dialog by keyboard", () => {
  it("chooses a secret column, confirms it, exports and gives the focus back", async () => {
    const page = await open("?screen=kit&state=normal&lang=en#/dev/components");
    const opener = page.getByRole("button", { name: "Export CSV" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Export data" });
    await dialog.getByRole("region", { name: "Wallets" }).waitFor();
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    const lock = dialog.getByRole("checkbox", { name: "Private key Secret" });
    await lock.focus();
    await page.keyboard.press("Space");
    expect(await lock.isChecked()).toBe(true);
    const go = dialog.getByRole("button", { name: "Export" });
    expect(await go.isDisabled()).toBe(true);
    await dialog.getByLabel("Master password").fill("fictional-pass-1234");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.type("EXPORT");
    await go.focus();
    await page.keyboard.press("Enter");
    const done = page.getByRole("dialog", { name: "Export finished" });
    await done.getByText("obsyd-wallets-2026-11-13.csv").waitFor();
    await page.keyboard.press("Escape");
    await done.waitFor({ state: "detached" });
    // Radix gives the focus back in a timeout after the dialog unmounts: wait for it, do not race it.
    await expect.poll(() => opener.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await page.content()).not.toContain("fictional-pass-1234");
    await page.close();
  }, 60_000);
});

describe("the reference states at 1200x800", () => {
  it.each(EXPORT_STATES)("%s fits without a scrollbar or a sideways scroll", async (_, query) => {
    const page = await open(`${query}&lang=en`);
    const fit = await page.getByRole("dialog").evaluate((dialog) => {
      const root = document.documentElement;
      const box = dialog.getBoundingClientRect();
      return {
        page: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight],
        sideways: dialog.scrollWidth - dialog.clientWidth,
        inside: box.top >= 0 && box.bottom <= window.innerHeight,
      };
    });
    expect(fit).toEqual({ page: [0, 0], sideways: 0, inside: true });
    await page.close();
  });
});
