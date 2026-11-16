import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Browser } from "playwright-core";
import type { Lang, Size } from "./args.ts";
import type { StateEntry } from "./select.ts";

// A fixed moment, so that anything that shows the time looks the same in every shot.
const FIXED_TIME = new Date("2026-01-15T12:00:00Z");

// Animations, transitions and the caret are switched off for reproducible bytes.
const FREEZE_CSS =
  "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";

export function pageUrl(baseUrl: string, entry: StateEntry, lang: Lang): string {
  return `${baseUrl}/${entry.query}&lang=${lang}`;
}

export async function captureState(
  browser: Browser,
  baseUrl: string,
  entry: StateEntry,
  lang: Lang,
  size: Size,
  outFile: string,
): Promise<void> {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "reduce",
    locale: lang === "ru" ? "ru-RU" : "en-US",
    timezoneId: "UTC",
  });
  try {
    const page = await context.newPage();
    await page.clock.setFixedTime(FIXED_TIME);
    await page.goto(pageUrl(baseUrl, entry, lang));
    await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
    await page.addStyleTag({ content: FREEZE_CSS });
    await page.evaluate(() => document.fonts.ready);
    mkdirSync(dirname(outFile), { recursive: true });
    await page.screenshot({ path: outFile, animations: "disabled", caret: "hide" });
  } finally {
    await context.close();
  }
}
