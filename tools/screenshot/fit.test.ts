import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inspectSmall } from "./fit.ts";
import type { StateEntry } from "./select.ts";
import { type StaticServer, serveDirectory } from "./serve.ts";

// Integration test (Z01, Z02): the 1200×800 page of a state in the installed Chrome.
const entry = (file: string): StateEntry => ({
  id: 0,
  module: 0,
  screen: "test",
  state: "normal",
  name: "test__normal",
  query: `${file}?screen=test`,
  shots: { en: "test__normal__en.png", ru: "test__normal__ru.png" },
});

let browser: Browser;
let server: StaticServer;

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), "obsyd-fit-"));
  const ready = "<script>window.__ready = true</script>";
  writeFileSync(join(root, "calm.html"), `<!doctype html><body>${ready}<p>Fine</p></body>`);
  writeFileSync(
    join(root, "broken.html"),
    `<!doctype html><body>${ready}<script>setTimeout(() => { throw new Error("boom") })</script></body>`,
  );
  writeFileSync(
    join(root, "tall.html"),
    `<!doctype html><body>${ready}<div style="height: 2000px"></div></body>`,
  );
  server = await serveDirectory(root);
  browser = await chromium.launch({ channel: "chrome", headless: true });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const options = { fit: true, a11y: false, seen: new Set<string>() };

describe("inspectSmall", () => {
  it("passes a page that fits and throws nothing", async () => {
    const small = await inspectSmall(browser, server.url, entry("calm.html"), "en", options);
    expect(small.fit).toEqual({ ok: true, problems: [] });
  });

  it("fails a page that scrolls", async () => {
    const small = await inspectSmall(browser, server.url, entry("tall.html"), "en", options);
    expect(small.fit.problems).toContain("page scroll");
  });

  it("fails a page that throws (§7: no page errors, Z02)", async () => {
    const small = await inspectSmall(browser, server.url, entry("broken.html"), "en", options);
    expect(small.fit.ok).toBe(false);
    expect(small.fit.problems).toContain("page error: boom");
  });
});
