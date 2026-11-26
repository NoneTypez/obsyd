import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The projects screen (J01) in a real browser, on the stub build: no scroll bar of the page and no sideways table
// scroll in any reference state at the smallest window; create, edit and delete with the keyboard and the mouse.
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

async function projects(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=projects&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

/** Whether the page (not a card) has a scroll bar either way, or a table scrolls sideways. */
const overflows = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const pageScrolls =
      root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight;
    const sideways = [...document.querySelectorAll("table")].some((t) => {
      const box = t.parentElement;
      return box !== null && box.scrollWidth > box.clientWidth;
    });
    return pageScrolls || sideways;
  });

const rows = (page: Page) =>
  page
    .locator("tbody tr[data-id]")
    .evaluateAll((all) => all.map((r) => (r as HTMLElement).dataset.id));

describe("the projects screen in Chrome (J01)", () => {
  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=many",
    "state=long",
    "state=long&group=ended",
    "state=normal&overlay=project-new",
    "state=normal&overlay=project-new-error",
    "state=normal&overlay=project-menu&target=orbit",
    "state=normal&overlay=project-delete",
    "state=normal&sort=asc&by=name",
    "state=many&sort=desc&by=progress",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await projects(query);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("creates a project from the keyboard, refusing an empty name first", async () => {
    const page = await projects("state=normal");
    await page.getByRole("button", { name: "New project" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New project" });
    await dialog.getByRole("button", { name: "Create project" }).click();
    await expect.poll(() => dialog.getByText("Enter a project name.").count()).toBe(1);
    await dialog.getByLabel("Name").fill("Vela Perps");
    await dialog.getByRole("checkbox", { name: "SUI" }).press("Space");
    await dialog.getByRole("button", { name: "Create project" }).press("Enter");
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    expect((await rows(page))[0]).toBe("new1");
    expect(await page.getByRole("img", { name: "SUI" }).count()).toBeGreaterThan(1);
    await page.close();
  }, 60_000);

  it("edits and deletes a project from its row menu", async () => {
    const page = await projects("state=normal");
    const more = page.locator('tr[data-id="kite"]').getByRole("button", { name: "More actions" });
    await more.press("Enter");
    await page.getByRole("menuitem", { name: "Edit project" }).click();
    const form = page.getByRole("dialog", { name: "Edit project" });
    await form.getByLabel("Name").fill("Kite DEX v2");
    await form.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => page.getByText("Kite DEX v2").count()).toBe(1);
    await more.press("Enter");
    await page.getByRole("menuitem", { name: "Delete project" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete Kite DEX v2?" });
    await confirm.getByRole("button", { name: "Delete project" }).click();
    await expect.poll(() => page.locator('tr[data-id="kite"]').count()).toBe(0);
    expect(await overflows(page)).toBe(false);
    await page.close();
  }, 60_000);
});
