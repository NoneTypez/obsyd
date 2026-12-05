import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// Export everything (O02) in a real browser on the stub build, as section 18 of the prototype's a11y.mjs: the Data
// tab lists the 17 sets, «Choose data…» starts with nothing, «All data sets» and the secret columns open the gate,
// the result is a dated folder; «Export everything» ticks all 17; every module's «Export CSV» ticks its own set.
// The four Data tab states and the nine entry states fit 1200x800 without a page scroll.
const SMALL = { width: 1200, height: 800 };
const ENTRIES: [string, string][] = [
  ["screen=exchanges&state=normal", "Exchange accounts"],
  ["screen=exchange&state=normal&tab=accounts", "Exchange accounts"],
  ["screen=exchange&state=normal&tab=balances", "Exchange balances"],
  ["screen=exchange&state=normal&tab=addresses", "Exchange deposit addresses"],
  ["screen=projects&state=normal", "Projects"],
  ["screen=project&state=normal&tab=checklist", "Project tasks"],
  ["screen=project&state=normal&tab=volume", "Volume and fees"],
  ["screen=runs&state=normal", "Runs"],
  ["screen=plugins&state=normal", "Plugins"],
  ["screen=log&state=normal", "Run log"],
  ["screen=log&state=normal&tab=audit", "Audit log"],
];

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
  const page = await browser.newPage({ viewport: SMALL });
  await page.goto(`${server.url}/?${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const pageScrolls = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
  });

async function ticked(dialog: Locator): Promise<string[]> {
  const list = dialog.getByRole("list", { name: "Data sets" });
  await list.waitFor();
  const boxes = list.getByRole("checkbox", { checked: true });
  return boxes.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? ""));
}

describe("the Data tab of the settings in Chrome (O02)", () => {
  it.each(["state=normal", "state=loading", "state=error", "state=offline&net=off"])(
    "has no page scroll at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=settings&${query}&tab=data`);
      expect(await pageScrolls(page)).toBe(false);
      await page.close();
    },
  );

  it("starts with nothing, ticks all, opens the gate for the secrets and lands in a folder", async () => {
    const page = await open("screen=settings&state=normal&tab=data");
    const table = page.getByRole("table", { name: "Data sets" });
    expect(await table.getByRole("row").count()).toBe(18);
    await page.getByRole("button", { name: "Choose data…" }).click();
    const dialog = page.getByRole("dialog", { name: "Export data" });
    expect(await ticked(dialog)).toEqual([]);
    await dialog.getByText("Nothing chosen yet").waitFor();
    const go = dialog.getByRole("button", { name: "Export" });
    expect(await go.isDisabled()).toBe(true);
    await dialog.getByText("All data sets", { exact: true }).click();
    expect(await ticked(dialog)).toHaveLength(17);
    expect(await go.isDisabled()).toBe(false);
    await dialog.getByText("Include all secret columns", { exact: true }).click();
    expect(await go.isDisabled()).toBe(true);
    await dialog.getByLabel("Master password").fill("fictional-pass-1234");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.type("EXPORT");
    await go.click();
    const done = page.getByRole("dialog", { name: "Export finished" });
    await done.getByText("obsyd-export-2026-11-13/").waitFor();
    await page.close();
  }, 60_000);

  it("ticks every set from «Export everything»", async () => {
    const page = await open("screen=settings&state=normal&tab=data");
    await page.getByRole("button", { name: "Export everything" }).click();
    expect(await ticked(page.getByRole("dialog", { name: "Export data" }))).toHaveLength(17);
    await page.close();
  });
});

describe("every module's «Export CSV» in Chrome (O02, criterion 3)", () => {
  it.each(ENTRIES)("%s ticks %s alone", async (query, set) => {
    const page = await open(query);
    await page.getByRole("button", { name: "Export CSV" }).click();
    const dialog = page.getByRole("dialog", { name: "Export data" });
    expect(await ticked(dialog)).toEqual([set]);
    expect(await pageScrolls(page)).toBe(false);
    await page.close();
  });
});
