import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildStub, STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of the first run (A01) in a real browser (Chrome), on the stub build.
const PASSWORD = "harbor-lamp-42-silent";
const DEMO_KEY = "OBSYD-K7MQ-X94H-D3VR-8TN5-WZPC-6EAB-JY2F";
const STATES = [
  "welcome&state=normal",
  "create-password&state=normal",
  "create-password&state=weak",
  "create-password&state=mismatch",
  "create-password&state=ready",
  "create-password&state=loading",
  "recovery-key&state=normal",
  "recovery-key&state=confirmed",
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

describe("the first run in the browser", () => {
  it("goes from the welcome through the password and the key to the dashboard", async () => {
    const page = await open("welcome&state=normal");
    await page.getByRole("button", { name: "Create vault" }).click();
    await page.getByLabel("Master password").fill(PASSWORD);
    await page.getByLabel("Repeat password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create vault" }).click();
    await page.getByText(DEMO_KEY).waitFor();
    const next = page.getByRole("button", { name: "Continue" });
    expect(await next.isDisabled()).toBe(true);
    await page.getByText("I have saved the key in a safe place").click();
    await next.click();
    await page.getByRole("navigation", { name: "Main sections" }).waitFor();
    expect(new URL(page.url()).hash).toBe("#/dashboard");

    await page.evaluate(() => {
      window.location.hash = "#/access/recovery-key";
    });
    await page.waitForFunction(() => window.location.hash === "#/dashboard");
    expect(await page.content()).not.toContain(DEMO_KEY);
    await page.close();
  }, 60_000);

  it.each(STATES)("shows %s at 1200x800 without a scrollbar or page scroll", async (query) => {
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
