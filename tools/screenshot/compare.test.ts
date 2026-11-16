import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";
import { COMPARE_PADDING, composeComparison } from "./compare.ts";

async function solidPng(file: string, color: string, width: number, height: number): Promise<void> {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<body style="margin:0;background:${color}"></body>`);
  writeFileSync(file, await page.screenshot());
  await browser.close();
}

describe("composeComparison", () => {
  it("puts the reference and the current shot side by side in one file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "obsyd-compare-"));
    await solidPng(join(dir, "ref.png"), "#c00", 120, 80);
    await solidPng(join(dir, "now.png"), "#00c", 120, 80);
    const out = join(dir, "nested", "both.png");

    await composeComparison(join(dir, "ref.png"), join(dir, "now.png"), out);

    const bytes = readFileSync(out);
    expect(bytes.readUInt32BE(16)).toBe(COMPARE_PADDING * 3 + 120 * 2);
    expect(bytes.readUInt32BE(20)).toBeGreaterThan(80);
  }, 60_000);

  it("says which file is missing instead of failing in the browser", async () => {
    const dir = mkdtempSync(join(tmpdir(), "obsyd-compare-"));
    await expect(
      composeComparison(join(dir, "none.png"), join(dir, "now.png"), join(dir, "out.png")),
    ).rejects.toThrow(/reference screenshot not found/);
    expect(existsSync(join(dir, "out.png"))).toBe(false);
  });
});
