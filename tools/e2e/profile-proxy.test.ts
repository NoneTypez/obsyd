import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The proxy of a profile (P05) in a real browser, on the stub build: a new proxy is checked and saved for the
// profile, another is chosen from the list, a stored one is checked again, and no reference state of the proxy
// dialogs scrolls the page or sideways at the smallest window.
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

const OVERLAYS = [
  "proxy-pick",
  "proxy-new",
  "proxy-checking",
  "proxy-check-ok",
  "proxy-check-fail",
] as const;

describe("the proxy of a profile in Chrome (P05)", () => {
  it("checks a new proxy, saves it for the profile and never shows its password again", async () => {
    const page = await open("screen=profile&state=normal&tab=proxy");
    await page.getByRole("button", { name: "Change" }).click();
    await page.getByRole("button", { name: "Add a new proxy" }).click();
    const dialog = page.getByRole("dialog", { name: "New proxy" });
    await dialog.getByLabel("Host").fill("198.51.100.77");
    await dialog.getByLabel("Port").fill("1080");
    await dialog.getByLabel("Login").fill("user77");
    await dialog.getByLabel("Password", { exact: true }).fill("fictional-proxy-0077");
    await dialog.getByLabel("Password", { exact: true }).press("Enter");
    await dialog.getByText("Works. Replied in 182 ms.").waitFor();
    await dialog.getByRole("button", { name: "Save proxy" }).click();
    await dialog.waitFor({ state: "detached" });
    await page.getByText("198.51.100.77:1080").waitFor();
    expect(await page.getByText("fictional-proxy-0077").count()).toBe(0);
    await page.close();
  }, 60_000);

  it("shows a proxy that does not answer and keeps the dialog open", async () => {
    const page = await open("screen=profile&state=empty&tab=proxy");
    await page.getByRole("button", { name: "Choose proxy" }).click();
    await page.getByRole("button", { name: "Add a new proxy" }).click();
    const dialog = page.getByRole("dialog", { name: "New proxy" });
    await dialog.getByLabel("Host").fill("203.0.113.8");
    await dialog.getByLabel("Port").fill("8080");
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await dialog.getByText("No reply within 10 seconds.").waitFor();
    expect(await dialog.getByRole("button", { name: "Save proxy" }).count()).toBe(0);
    await page.close();
  }, 60_000);

  it("chooses another proxy with the keyboard and checks it", async () => {
    const page = await open("screen=profile&state=normal&tab=proxy");
    await page.getByRole("button", { name: "Change" }).click();
    const dialog = page.getByRole("dialog", { name: "Proxy for this profile" });
    await dialog.getByRole("radio").first().focus();
    await page.keyboard.press("ArrowDown");
    await dialog.getByRole("button", { name: "Use proxy" }).click();
    await dialog.waitFor({ state: "detached" });
    await page.getByText("198.51.100.31:1080").waitFor();
    await page.getByRole("button", { name: "Check" }).click();
    await page.getByText("Replied in 182 ms").waitFor();
    await page.close();
  }, 60_000);

  it.each(OVERLAYS)(
    "has no page scroll and nothing sideways at 1200×800: %s",
    async (overlay) => {
      const page = await open(`screen=profile&state=normal&tab=proxy&overlay=${overlay}`, {
        width: 1200,
        height: 800,
      });
      await page.getByRole("dialog").waitFor();
      const scrolls = await page.evaluate(() => {
        const root = document.documentElement;
        const dialog = document.querySelector("[role=dialog]");
        const box = dialog?.getBoundingClientRect();
        const inside = box
          ? box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth
          : false;
        return [root.scrollWidth > root.clientWidth, root.scrollHeight > root.clientHeight, inside];
      });
      expect(scrolls).toEqual([false, false, true]);
      await page.close();
    },
    60_000,
  );
});
