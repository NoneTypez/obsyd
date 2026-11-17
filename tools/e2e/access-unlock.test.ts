import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildStub, STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// End-to-end checks of unlocking, signing in with the recovery key and resetting the vault (A02), on the stub build.
const STUB_PASSWORD = "fictional-pass-1234";
const NEW_PASSWORD = "harbor-lamp-42-silent";
const DEMO_KEY = "OBSYD-K7MQ-X94H-D3VR-8TN5-WZPC-6EAB-JY2F";
const NEW_KEY = "OBSYD-4NHB-R2XQ-9WDC-T7KM-E5VZ-PJ3A-8GYF";
const STATES = [
  "unlock&state=normal",
  "unlock&state=error",
  "unlock&state=loading",
  "unlock&state=normal&overlay=wipe",
  "unlock&state=normal&overlay=wipe-ready",
  "autolock&state=normal",
  "autolock&state=error",
  "forgot&state=normal",
  "forgot&state=error",
  "new-password&state=normal",
  "new-key&state=normal",
  "new-key&state=confirmed",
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

const hash = (page: Page) => new URL(page.url()).hash;

describe("locked → sign in", () => {
  it("refuses a wrong password with one message and opens the shell with the right one", async () => {
    const page = await open("unlock&state=normal");
    await page.getByLabel("Master password").fill("harbor-lamp-41");
    await page.getByRole("button", { name: "Unlock", exact: true }).click();
    await page.getByText("Wrong password.").waitFor();
    expect(hash(page)).toBe("#/access/unlock");
    await page.getByLabel("Master password").fill(STUB_PASSWORD);
    await page.getByLabel("Master password").press("Enter");
    await page.getByRole("navigation", { name: "Main sections" }).waitFor();
    expect(hash(page)).toBe("#/dashboard");
    await page.close();
  }, 60_000);

  it("lists the runs that go on while locked and unlocks the same way", async () => {
    const page = await open("autolock&state=normal");
    await page.getByText(/2 runs are still going\./).waitFor();
    await page.getByText("Nebula L2 · claim").waitFor();
    await page.getByLabel("Master password").fill(STUB_PASSWORD);
    await page.getByRole("button", { name: "Unlock", exact: true }).click();
    await page.getByRole("navigation", { name: "Main sections" }).waitFor();
    await page.close();
  }, 60_000);
});

describe("forgot password → recovery key → new key", () => {
  it("signs in with the key, shows the new key once and ends in the shell", async () => {
    const page = await open("unlock&state=normal");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByLabel("Recovery key").fill(DEMO_KEY);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Master password").fill(NEW_PASSWORD);
    await page.getByLabel("Repeat password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByText(NEW_KEY).waitFor();
    const next = page.getByRole("button", { name: "Continue" });
    expect(await next.isDisabled()).toBe(true);
    await page.getByText("I have saved the key in a safe place").click();
    await next.click();
    await page.getByRole("navigation", { name: "Main sections" }).waitFor();
    expect(await page.content()).not.toContain(NEW_KEY);
    await page.close();
  }, 60_000);

  it("comes back to the key screen when the key does not fit", async () => {
    const page = await open("forgot&state=normal");
    await page.getByLabel("Recovery key").fill("OBSYD-2222-3333-4444-5555-6666-7777-8888");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Master password").fill(NEW_PASSWORD);
    await page.getByLabel("Repeat password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByText("This key does not match the vault.").waitFor();
    expect(hash(page)).toBe("#/access/forgot");
    await page.close();
  }, 60_000);
});

describe("reset", () => {
  it("opens only with the exact word and ends on the welcome screen", async () => {
    const page = await open("forgot&state=normal");
    await page.getByRole("button", { name: "I lost the password and the key" }).click();
    const action = page.getByRole("button", { name: "Delete everything" });
    await page.getByLabel("Type DELETE to confirm").fill("delete");
    expect(await action.isDisabled()).toBe(true);
    await page.getByLabel("Type DELETE to confirm").fill("DELETE");
    expect(await action.isDisabled()).toBe(false);
    await action.click();
    await page.getByRole("heading", { name: "Welcome to OBSYD" }).waitFor();
    expect(hash(page)).toBe("#/access/welcome");
    await page.close();
  }, 60_000);
});

describe("the states at 1200x800", () => {
  it.each(STATES)("shows %s without a scrollbar or page scroll", async (query) => {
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
