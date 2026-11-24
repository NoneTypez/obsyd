import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The page of a profile (P03) in a real browser, on the stub build: it opens from the list, its tabs follow the
// keyboard and the route, its notes save themselves, and no reference state scrolls the page or sideways at the
// smallest window.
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
  ["overview", "normal"],
  ["overview", "loading"],
  ["overview", "error"],
  ["overview", "long"],
  ["accounts", "normal"],
  ["accounts", "empty"],
  ["proxy", "normal"],
  ["proxy", "empty"],
  ["projects", "normal"],
  ["projects", "empty"],
  ["notes", "normal"],
  ["notes", "empty"],
] as const;

describe("the profile page in Chrome (P03)", () => {
  it("opens from the name in the list and goes back with «All profiles»", async () => {
    const page = await open("screen=profiles&state=normal");
    await page.getByRole("button", { name: /Farm 014/ }).click();
    await page.getByRole("heading", { name: "Farm 014" }).waitFor();
    expect(page.url()).toContain("#/profiles/farm014");
    await page.getByRole("button", { name: "All profiles" }).click();
    await page.getByRole("navigation", { name: "Groups" }).waitFor();
    await page.close();
  }, 60_000);

  it("moves between the tabs with the arrows and names the tab in the route", async () => {
    const page = await open("screen=profile&state=normal&tab=overview");
    await page.getByRole("tab", { name: "Overview" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.getByText("farm014#2210").waitFor();
    expect(page.url()).toContain("#/profiles/farm014/accounts");
    await page.keyboard.press("End");
    await page.getByRole("textbox", { name: "Notes" }).waitFor();
    expect(page.url()).toContain("#/profiles/farm014/notes");
    await page.close();
  }, 60_000);

  it("saves the notes once the typing stops and keeps them on the tab", async () => {
    const page = await open("screen=profile&state=empty&tab=notes");
    await page.getByText("No notes yet.").waitFor();
    await page.getByRole("textbox", { name: "Notes" }).fill("Season 2 snapshot in December");
    await page.getByText("Saved", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Projects" }).click();
    await page.getByRole("tab", { name: "Notes" }).click();
    expect(await page.getByRole("textbox", { name: "Notes" }).inputValue()).toBe(
      "Season 2 snapshot in December",
    );
    await page.close();
  }, 60_000);

  it.each(STATES)(
    "has no page scroll and nothing sideways at 1200×800: %s %s",
    async (tab, state) => {
      const page = await open(`screen=profile&state=${state}&tab=${tab}`, {
        width: 1200,
        height: 800,
      });
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const sideways = [...document.querySelectorAll("main *")].some(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
        );
        return [
          root.scrollWidth > root.clientWidth,
          root.scrollHeight > root.clientHeight,
          sideways,
        ];
      });
      expect(scrolls).toEqual([false, false, false]);
      await page.close();
    },
    60_000,
  );
});
