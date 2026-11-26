import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The project card (J02) in a real browser, on the stub build: no scroll bar of the page and no sideways table
// scroll in any reference state of the checklist at the smallest window; the list opens the card, and the checklist
// is changed with the keyboard and the mouse.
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

async function open(query: string, size = { width: 1200, height: 800 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?${query}&lang=en`);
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

const labels = (page: Page) =>
  page
    .locator("tbody tr[data-id] td:nth-child(2)")
    .evaluateAll((all) => all.map((cell) => cell.textContent));

const more = (page: Page, label: string) =>
  page.getByRole("row").filter({ hasText: label }).getByRole("button", { name: "More actions" });

describe("the project card in Chrome (J02)", () => {
  it.each([
    "state=normal",
    "state=loading",
    "state=empty",
    "state=error",
    "state=long",
    "state=normal&overlay=project-edit",
    "state=normal&overlay=project-delete",
    "state=normal&overlay=task-add",
    "state=normal&overlay=task-add-error",
    "state=normal&overlay=task-edit",
    "state=normal&overlay=task-delete",
    "state=normal&overlay=task-menu&target=t3",
  ])(
    "has no page scroll and no sideways table scroll at 1200×800: %s",
    async (query) => {
      const page = await open(`screen=project&tab=checklist&${query}`);
      expect(await overflows(page)).toBe(false);
      await page.close();
    },
    60_000,
  );

  it("opens the card from the list by the project's name", async () => {
    const page = await open("screen=projects&state=normal");
    await page.getByRole("button", { name: "Nebula L2" }).click();
    await expect.poll(() => page.getByRole("tab", { name: "Checklist" }).count()).toBe(1);
    expect(page.url()).toContain("#/projects/nebula");
    await expect.poll(() => labels(page).then((all) => all.length)).toBe(8);
    await page.close();
  }, 60_000);

  it("adds a task from the keyboard, refusing an empty label first", async () => {
    const page = await open("screen=project&tab=checklist&state=normal");
    await page.getByRole("button", { name: "Add task" }).click();
    const dialog = page.getByRole("dialog", { name: "New task" });
    await dialog.getByRole("button", { name: "Add task" }).click();
    await expect.poll(() => dialog.getByText("Enter a task name.").count()).toBe(1);
    await dialog.getByLabel("Task").fill("Vote on the proposal");
    await dialog.getByRole("button", { name: "Add task" }).press("Enter");
    await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
    await expect.poll(() => labels(page).then((all) => all.at(-1))).toBe("Vote on the proposal");
    await expect.poll(() => page.getByText("Tasks").locator("..").textContent()).toBe("Tasks9");
    await page.close();
  }, 60_000);

  it("moves a task up and deletes it from its menu", async () => {
    const page = await open("screen=project&tab=checklist&state=normal");
    await more(page, "Claim tokens").click();
    await page.getByRole("menuitem", { name: "Move up" }).click();
    await expect.poll(() => labels(page).then((all) => all.at(-2))).toBe("Claim tokens");
    await more(page, "Claim tokens").click();
    await page.getByRole("menuitem", { name: "Delete task" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete the task “Claim tokens”?" });
    await confirm.getByRole("button", { name: "Delete task" }).click();
    await expect.poll(() => labels(page).then((all) => all.length)).toBe(7);
    expect(await labels(page)).not.toContain("Claim tokens");
    await page.close();
  }, 60_000);

  it("deletes the project from the head and lands on the list", async () => {
    const page = await open("screen=project&tab=checklist&state=normal");
    await page.getByRole("button", { name: "Delete project" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete Nebula L2?" });
    await confirm.getByRole("button", { name: "Delete project" }).click();
    await expect.poll(() => page.url()).toMatch(/#\/projects$/);
    await expect.poll(() => page.getByRole("button", { name: "Orbit Bridge" }).count()).toBe(1);
    expect(await page.getByRole("button", { name: "Nebula L2" }).count()).toBe(0);
    await page.close();
  }, 60_000);
});
