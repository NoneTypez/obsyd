import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// An own exchange on the exchanges screens (E09b) in a real browser, on the stub build with its fictional adapter
// (`adapter=acme`, not a reference state): connect it with a key check, open its card with the accounts and the
// balances, and follow «Own exchange» to the exchange adapters of the plugins.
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

async function exchanges(query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${server.url}/?screen=exchanges&${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const NAME = "Acme Exchange";
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

describe("an own exchange in Chrome (E09b)", () => {
  it("connects through its adapter and shows its card with accounts and balances", async () => {
    const page = await exchanges("state=normal&adapter=acme");
    await row(page, NAME).getByRole("button", { name: "Connect" }).click();
    const dialog = page.getByRole("dialog", { name: `Connect ${NAME}` });
    expect(await dialog.getByLabel("Passphrase").count()).toBe(0);
    await dialog.getByLabel("API key").fill("fictional-key");
    // check:secrets-allow: a fictional value typed into the field
    await dialog.getByLabel("API secret").fill("fictional-value");
    await dialog.getByRole("button", { name: "Check key" }).click();
    await dialog.getByText(`${NAME} accepted the key`).waitFor();
    await dialog.getByRole("button", { name: `Connect ${NAME}` }).click();
    await dialog.waitFor({ state: "detached" });
    await row(page, NAME).getByText("Connected", { exact: true }).waitFor();

    await row(page, NAME).getByRole("button", { name: NAME }).click();
    await page.getByRole("heading", { level: 1, name: NAME }).waitFor();
    const tabs = await page.getByRole("tab").allTextContents();
    expect(tabs).toEqual(["Accounts", "Balances"]);
    expect(await page.getByRole("button", { name: "Withdraw to wallet" }).count()).toBe(0);
    await page.getByRole("tab", { name: "Balances" }).click();
    await page.getByRole("tab", { name: "Balances", selected: true }).waitFor();
    await page.getByRole("table").getByRole("row").nth(1).waitFor();
    await page.close();
  }, 60_000);

  it("leads «Own exchange» to the exchange adapters of the plugins", async () => {
    const page = await exchanges("state=normal");
    await page.getByText("Own exchange: add an adapter in Plugins → Exchange adapters").click();
    await page.getByRole("tab", { name: /Exchange adapters/, selected: true }).waitFor();
    await page.close();
  }, 60_000);
});
