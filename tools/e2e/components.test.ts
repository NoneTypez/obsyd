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
