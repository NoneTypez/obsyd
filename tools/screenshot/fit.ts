import type { Browser, Page } from "playwright-core";
import { auditPage, type Issue } from "./a11y.ts";
import type { Lang } from "./args.ts";
import { pageUrl } from "./capture.ts";
import type { StateEntry } from "./select.ts";

export const SMALL = { width: 1200, height: 800 };

const FREEZE_CSS = "*,*::before,*::after{animation:none!important;transition:none!important}";

export interface Fit {
  ok: boolean;
  /** What does not fit, for the report: "page scroll", "sideways", "dialog outside". */
  problems: string[];
}

export interface Small {
  fit: Fit;
  /** Accessibility issues of the page (Z02); empty when not audited. */
  issues: Issue[];
}

export interface SmallOptions {
  fit: boolean;
  a11y: boolean;
  /** Kinds of control whose focus was already checked in this sweep. */
  seen: Set<string>;
}

async function fitOf(page: Page): Promise<Fit> {
  const problems = await page.evaluate(() => {
    const root = document.documentElement;
    const found: string[] = [];
    if (root.scrollHeight > root.clientHeight) found.push("page scroll");
    if (root.scrollWidth > root.clientWidth) found.push("sideways");
    for (const el of document.querySelectorAll(
      '[role="dialog"], [role="menu"], [role="listbox"]',
    )) {
      const box = el.getBoundingClientRect();
      const inside =
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= innerWidth + 0.5 &&
        box.bottom <= innerHeight + 0.5;
      if (!inside) found.push(`${el.getAttribute("role")} outside`);
    }
    return found;
  });
  return { ok: problems.length === 0, problems };
}

/**
 * Opens a state at the smallest window (1200×800) with motion off, so nothing is measured mid-animation; checks
 * that the page has no scroll or sideways bar and every open dialog, menu or list lies inside the window, then
 * audits its accessibility (Z02). Fit goes first: the audit moves the focus.
 */
export async function inspectSmall(
  browser: Browser,
  baseUrl: string,
  entry: StateEntry,
  lang: Lang,
  options: SmallOptions,
): Promise<Small> {
  const context = await browser.newContext({
    viewport: SMALL,
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "reduce",
    locale: lang === "ru" ? "ru-RU" : "en-US",
    timezoneId: "UTC",
  });
  try {
    const page = await context.newPage();
    // An error thrown in the page is a broken state (§7 «no page errors», Z02).
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`page error: ${error.message.split("\n")[0]}`));
    await page.goto(pageUrl(baseUrl, entry, lang));
    await page.waitForFunction(() => (window as { __ready?: boolean }).__ready === true);
    await page.addStyleTag({ content: FREEZE_CSS });
    await page.evaluate(() => document.fonts.ready);
    const measured = options.fit ? await fitOf(page) : { ok: true, problems: [] };
    const problems = [...measured.problems, ...errors];
    const fit = { ok: problems.length === 0, problems };
    const issues = options.a11y ? await auditPage(page, options.seen) : [];
    return { fit, issues };
  } finally {
    await context.close();
  }
}
