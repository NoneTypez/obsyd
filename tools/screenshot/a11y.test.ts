import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditPage, type Issue } from "./a11y.ts";
import { type StaticServer, serveDirectory } from "./serve.ts";

// Integration test (Z02): the audit on a small page in the installed Chrome, one flaw of each kind.
const PAGE = `<!doctype html><html><head><style>
  body { margin: 0; background: #23272d; color: #dfe3e8; font: 13px sans-serif; }
  button { min-width: 40px; height: 36px; background: #2a2f36; color: #dfe3e8; border: 1px solid #444c56; }
  button:focus-visible { outline: 2px solid #a9c2f2; outline-offset: 2px; }
  .ring-less:focus-visible { outline: none; }
  .row { background: linear-gradient(90deg, rgba(126,163,234,0.16), rgba(126,163,234,0.03)); padding: 8px; }
</style></head><body>
  <main>
    <p id="fine">Readable text</p>
    <p style="color: #6a737e">Dim note</p>
    <p style="color: rgba(223,227,232,0.3)">Faded words</p>
    <p style="font-size: 26px; color: #888f99">Large heading</p>
    <button>Save</button>
    <button disabled style="color: #6a737e">Unavailable</button>
    <div aria-hidden="true"><p style="color: #3a3f46">Behind the dialog</p></div>
    <button aria-label=""><svg width="16" height="16" aria-hidden="true"><rect width="16" height="16" fill="#dfe3e8"/></svg></button>
    <button style="min-width: 0; width: 20px; height: 20px; padding: 0">x</button>
    <button class="ring-less">Quiet</button>
    <div style="display: flex"><p style="width: 80px; margin: 0; overflow: hidden; white-space: nowrap">Farm 022 with a very long profile name</p><div style="width: 200px; height: 20px; background: #dfe3e8"></div></div>
    <div style="position: relative; height: 24px"><p style="margin: 0; color: #6a737e">Under the bar</p><div style="position: absolute; inset: 0; background: #2a2f36"></div></div>
    <div style="position: relative; height: 24px"><p style="margin: 0; line-height: 24px; color: #98a1ab">Half under the bar</p><div style="position: absolute; left: 0; right: 0; top: 13px; height: 30px; background: #2a2f36; border-top: 1px solid #3d444d"></div></div>
    <div style="height: 30px; overflow: hidden"><div style="height: 22px"></div><p style="margin: 0; padding: 0; line-height: 20px; border-top: 1px solid #343a42; color: #98a1ab; background: #343a42">Cut by the scroll</p></div>
    <div class="row"><span style="color: #98a1ab">0x12…ab34</span></div>
    <input aria-label="Search" placeholder="Search wallets" style="height: 36px; color: #dfe3e8; background: #191c20">
  </main>
</body></html>`;

let browser: Browser;
let server: StaticServer;
let page: Page;
let issues: Issue[];

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), "obsyd-a11y-"));
  writeFileSync(join(root, "index.html"), PAGE);
  server = await serveDirectory(root);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(`${server.url}/index.html`);
  issues = await auditPage(page, new Set());
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const of = (rule: Issue["rule"]) =>
  issues.filter((issue) => issue.rule === rule).map((issue) => issue.what);

describe("auditPage (Z02)", () => {
  it("finds text below AA, over translucent colour too, and spares large, disabled and hidden text", () => {
    const low = of("contrast");
    expect(low).toContain("Dim note");
    expect(low).toContain("Faded words");
    expect(low.some((what) => /Readable|Large heading|Unavailable|Behind|Save/.test(what))).toBe(
      false,
    );
  });

  it("measures text only where it is drawn: not past its own clip, not under a floating bar", () => {
    const low = of("contrast");
    expect(low.some((what) => what.startsWith("Farm 022"))).toBe(false);
    expect(low).not.toContain("Under the bar");
    // A line a floating bar covers in part is read once the person scrolls it out, not where the bar cuts it.
    expect(low).not.toContain("Half under the bar");
    // A line the scroll box shows less than half of is reached by scrolling, not read where it is cut.
    expect(low).not.toContain("Cut by the scroll");
  });

  it("measures text on a gradient against the pixels under it", () => {
    // #98a1ab on the selected-row wash is about 4.3: below 4.5.
    const row = issues.find((issue) => issue.what === "0x12…ab34");
    expect(row?.detail).toMatch(/^4\.[23]\d? < 4\.5 \(#98a1ab on #[0-9a-f]{6}\)$/);
  });

  it("names a control without an accessible name", () => {
    expect(of("name")).toEqual([expect.stringMatching(/^button/)]);
  });

  it("finds a target below 32 px", () => {
    expect(of("target")).toEqual(["button x"]);
  });

  it("finds a control whose focus does not show, and only that one", () => {
    expect(of("focus")).toEqual(["button Quiet"]);
  });

  it("checks a kind of control once over the whole sweep", async () => {
    const seen = new Set<string>();
    await auditPage(page, seen);
    const again = await auditPage(page, seen);
    expect(again.filter((issue) => issue.rule === "focus")).toEqual([]);
  }, 30_000);
});
