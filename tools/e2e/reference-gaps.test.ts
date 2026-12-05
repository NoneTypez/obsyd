import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUB_BUILD } from "../screenshot/run.ts";
import { type StaticServer, serveDirectory } from "../screenshot/serve.ts";

// The smaller checks of the reference (§7, tools/p2/a11y.mjs 7, 12 and 18) in Chrome (Z02): the wash of a selected
// row, compact rows, the end-stop meters of the limits, the fade of a cut widget list and «Reroll amounts».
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

async function open(query: string): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${server.url}/${query}&lang=en`);
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
  return page;
}

const wash = (page: Page, row: number) =>
  page
    .locator("tbody tr[data-id]")
    .nth(row)
    .evaluate((tr) => getComputedStyle(tr).backgroundImage);

describe("the smaller reference checks in Chrome (§7, Z02)", { timeout: 30_000 }, () => {
  it("washes a selected row, not another, and washes a row ticked live", async () => {
    const page = await open("?screen=profiles&state=selected");
    expect(await wash(page, 0)).toContain("linear-gradient");
    expect(await wash(page, 5)).toBe("none");
    await page.locator("tbody tr[data-id]").nth(5).locator("label").click();
    expect(await wash(page, 5)).toContain("linear-gradient");
    await page.close();
  });

  it("keeps the table rows compact: 44 px at most", async () => {
    const page = await open("?screen=profiles&state=normal");
    const height = await page
      .locator("tbody tr[data-id]")
      .first()
      .evaluate((tr) => tr.getBoundingClientRect().height);
    expect(height).toBeLessThanOrEqual(44);
    await page.close();
  });

  it("keeps the boxes and the copy button of a fixed table at 32 px at 1200×800 (Z02)", async () => {
    const page = await open("?screen=exchange&state=long&tab=addresses");
    await page.setViewportSize({ width: 1200, height: 800 });
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll("tbody label, thead label, tbody button[aria-label]")]
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.width > 0)
        .map((box) => Math.min(box.width, box.height)),
    );
    expect(sizes.length).toBeGreaterThan(3);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(32);
    await page.close();
  });

  it("gives each of the three limits its end-stop meter", async () => {
    const page = await open("?screen=run-new&state=normal&target=nebula&step=limits");
    expect(await page.locator("[data-stop]").count()).toBe(3);
    await page.close();
  });

  it("fades a widget list that is cut", async () => {
    const page = await open("?screen=dashboard&state=normal");
    expect(await page.locator("[data-more]").count()).toBeGreaterThan(0);
    await page.close();
  });

  it("draws the random amounts again with «Reroll amounts»", async () => {
    const page = await open(
      "?screen=batch&state=preview&ex=binance&sel=w0%2Cw3%2Cw5%2Cw8&src=wallets&dir=deposit&tok=ETH&amt=0.002%20-%200.15&seed=1",
    );
    const amounts = () => page.locator("tbody").first().innerText();
    const before = await amounts();
    await page.getByRole("button", { name: "Reroll amounts" }).click();
    await expect.poll(amounts).not.toBe(before);
    await page.close();
  });
});
