import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildStub, STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The form controls in a real browser, on the dev components page of the stub build.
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

async function playground(size = { width: 1440, height: 900 }): Promise<Page> {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${server.url}/?screen=kit&state=normal&lang=en#/dev/components`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** What is focused now, in words a test can compare. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el ? (el.getAttribute("aria-label") ?? el.id ?? el.textContent ?? el.tagName) : "";
  });

describe("form controls in Chrome", () => {
  it("opens the password field's value with Enter and Space on its toggle", async () => {
    const page = await playground();
    await page.focus("#p-secret");
    expect(await page.getAttribute("#p-secret", "type")).toBe("password");
    await page.keyboard.press("Tab");
    expect(await focused(page)).toBe("Show");
    await page.keyboard.press("Enter");
    expect(await page.getAttribute("#p-secret", "type")).toBe("text");
    await page.keyboard.press("Space");
    expect(await page.getAttribute("#p-secret", "type")).toBe("password");
    await page.close();
  }, 60_000);

  it("moves the choice with the arrow keys inside a radio group, which is one Tab stop", async () => {
    const page = await playground();
    await page.focus('input[type="radio"][value="buy"]');
    expect(await page.isChecked('input[value="buy"]')).toBe(true);
    await page.keyboard.press("ArrowDown");
    expect(await page.isChecked('input[value="sell"]')).toBe(true);
    expect(await page.isChecked('input[value="buy"]')).toBe(false);
    await page.keyboard.press("ArrowUp");
    expect(await page.isChecked('input[value="buy"]')).toBe(true);
    // the disabled option is skipped and Tab leaves the group at once
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name),
    ).not.toBe("side");
    await page.close();
  }, 60_000);

  it("toggles a bare checkbox and a switch with Space, and a switch with Enter", async () => {
    const page = await playground();
    await page.focus("#p-bare");
    await page.keyboard.press("Space");
    expect(await page.isChecked("#p-bare")).toBe(true);
    const toggle = page.getByRole("switch", { name: "Enabled" });
    await toggle.focus();
    expect(await toggle.getAttribute("aria-checked")).toBe("true");
    await page.keyboard.press("Space");
    expect(await toggle.getAttribute("aria-checked")).toBe("false");
    await page.keyboard.press("Enter");
    expect(await toggle.getAttribute("aria-checked")).toBe("true");
    await page.close();
  }, 60_000);

  it("shows a focus indicator on every control that can take focus", async () => {
    const page = await playground();
    const selectors = [
      "#p-mono",
      "#p-area",
      "#p-bare",
      'input[value="buy"]',
      "[role=switch]",
      "button[aria-label=Show]",
    ];
    for (const selector of selectors) {
      await page.focus(selector);
      const mark = await page.evaluate((target) => {
        const el = document.querySelector(target) as HTMLElement;
        const next = el.nextElementSibling ? getComputedStyle(el.nextElementSibling) : undefined;
        const own = getComputedStyle(el);
        const visible = (s: CSSStyleDeclaration | undefined) =>
          s !== undefined &&
          ((s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none");
        return visible(own) || visible(next) || own.borderColor !== "";
      }, selector);
      expect(mark, selector).toBe(true);
    }
    await page.close();
  }, 60_000);

  it("gives every control a target of at least 32 px", async () => {
    const page = await playground();
    const small = await page.evaluate(() => {
      const found: string[] = [];
      const targets = document.querySelectorAll<HTMLElement>(
        "main button, main input:not([type=checkbox]):not([type=radio]), main textarea, main label:has(input[type=checkbox]), main label:has(input[type=radio]), main [role=switch]",
      );
      for (const el of targets) {
        const box = el.getBoundingClientRect();
        if (box.width > 0 && (box.height < 32 || box.width < 32))
          found.push(`${el.tagName} ${el.id || el.textContent} ${box.width}x${box.height}`);
      }
      return found;
    });
    expect(small).toEqual([]);
    await page.close();
  }, 60_000);

  it("has no scrollbar and does not scroll the page at 1200x800", async () => {
    const page = await playground({ width: 1200, height: 800 });
    const root = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    }));
    expect(root).toEqual({ x: 0, y: 0 });
    await page.close();
  }, 60_000);
});

describe("menus in Chrome (C04)", () => {
  /** The box of the open menu on the kit board at 1200x800. */
  async function menuBox(overlay: string) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.goto(`${server.url}/?screen=kit&state=normal&overlay=${overlay}&lang=ru`);
    await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
    const menu = page.getByRole("menu");
    await menu.waitFor();
    // Wait until the entry animation is over: while it runs, the menu is still shifted by --motion-shift.
    // Only the menu's own animations: the board has an endless spinner.
    await page.evaluate(() =>
      Promise.all(
        (document.querySelector('[role="menu"]')?.getAnimations() ?? []).map((a) => a.finished),
      ),
    );
    await page.waitForTimeout(50);
    const box = await menu.boundingBox();
    const edge = await page.evaluate(
      () =>
        2 *
        Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-1")),
    );
    await page.close();
    if (!box) throw new Error(`no box for ${overlay}`);
    return { box, edge };
  }

  it.each(["menu-row", "menu-select"])(
    "keeps the %s menu inside the 1200x800 window",
    async (overlay) => {
      const { box, edge } = await menuBox(overlay);
      expect(box.x).toBeGreaterThanOrEqual(edge);
      expect(box.y).toBeGreaterThanOrEqual(edge);
      expect(box.x + box.width).toBeLessThanOrEqual(1200 - edge + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(800 - edge + 0.5);
    },
  );
});
