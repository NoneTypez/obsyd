import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The profile dialogs (P02) in a real browser, on the stub build: a profile is created, the selected profiles are
// moved and deleted from the keyboard and the mouse, and no reference state scrolls the page or sideways at the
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

async function profiles(query: string, size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=profiles&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const settled = (page: Page) =>
  page.waitForFunction(() =>
    (document.querySelector('[role="dialog"], [role="menu"]')?.getAnimations() ?? []).every(
      (animation) => animation.playState === "finished",
    ),
  );

describe("the profile dialogs in Chrome (P02)", () => {
  it("creates a profile in a group, after the empty name is refused", async () => {
    const page = await profiles("state=normal");
    await page.getByRole("button", { name: "New profile" }).click();
    const dialog = page.getByRole("dialog", { name: "New profile" });
    await dialog.getByRole("button", { name: "Create profile" }).click();
    await dialog.getByText("Enter a profile name.").waitFor();
    await dialog.getByLabel("Name").fill("Farm 060");
    await dialog.getByRole("button", { name: /^Group/ }).click();
    await page.getByRole("menuitemradio", { name: "Cold storage" }).click();
    await dialog.getByRole("button", { name: "Create profile" }).click();
    await dialog.waitFor({ state: "detached" });
    await page.getByRole("navigation", { name: "Groups" }).getByText("Cold storage").click();
    await expect.poll(() => page.getByRole("row", { name: /Farm 060/ }).count()).toBe(1);
    await page.close();
  }, 60_000);

  it("moves and deletes the selected profiles", async () => {
    const page = await profiles("state=selected");
    await page.getByRole("button", { name: "Move to group" }).click();
    const move = page.getByRole("dialog", { name: "Move to group" });
    await move.getByText("Late airdrops").click();
    await move.getByRole("button", { name: "Move" }).click();
    await move.waitFor({ state: "detached" });
    const panel = page.getByRole("navigation", { name: "Groups" });
    await expect
      .poll(() => panel.getByRole("button", { name: /Late airdrops/ }).textContent())
      .toContain("13");
    // The box of a row is drawn by its label: ticked from the keyboard, as a person would.
    for (const name of ["Farm 014", "Farm 007"]) {
      await page
        .getByRole("row", { name: new RegExp(name) })
        .getByRole("checkbox")
        .focus();
      await page.keyboard.press("Space");
    }
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const remove = page.getByRole("dialog", { name: "Delete 2 profiles?" });
    await remove.getByLabel("Type 2 to confirm").fill("2");
    await remove.getByRole("button", { name: "Delete profiles" }).click();
    await remove.waitFor({ state: "detached" });
    await expect.poll(() => page.getByRole("row", { name: /Farm 014/ }).count()).toBe(0);
    await page.close();
  }, 60_000);

  it.each([
    ["normal", "profile-new", ""],
    ["normal", "profile-new-error", ""],
    ["normal", "group-new", ""],
    ["normal", "group-rename", "&group=main"],
    ["normal", "group-delete", "&group=main"],
    ["selected", "move", ""],
    ["selected", "delete-many", ""],
  ])(
    "has no page scroll and nothing sideways at 1200×800: %s %s",
    async (state, overlay, extra) => {
      const page = await profiles(`state=${state}&overlay=${overlay}${extra}`, {
        width: 1200,
        height: 800,
      });
      await settled(page);
      const box = await page.getByRole("dialog").boundingBox();
      expect(box?.width).toBe(440);
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector('[role="dialog"]');
        const inside = [...(dialog?.querySelectorAll("*") ?? [])].some(
          (el) =>
            el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible",
        );
        const fits = dialog ? dialog.getBoundingClientRect().bottom <= window.innerHeight : false;
        return [
          root.scrollWidth > root.clientWidth || root.scrollHeight > root.clientHeight,
          inside,
          fits,
        ];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );

  it("keeps the group menu inside the window at 1200×800", async () => {
    const page = await profiles("state=normal&overlay=group-menu&group=main", {
      width: 1200,
      height: 800,
    });
    await settled(page);
    const menu = await page.getByRole("menu").boundingBox();
    expect(menu?.width).toBe(232);
    expect((menu?.x ?? -1) >= 0 && (menu?.y ?? 0) + (menu?.height ?? 0) <= 800).toBe(true);
    await page.close();
  }, 60_000);
});
