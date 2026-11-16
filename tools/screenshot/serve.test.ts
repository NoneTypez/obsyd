import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { serveDirectory } from "./serve.ts";

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

function site(): string {
  const dir = mkdtempSync(join(tmpdir(), "obsyd-serve-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<h1>hi</h1>");
  writeFileSync(join(dir, "assets", "a.js"), "export {};");
  writeFileSync(join(dir, "assets", "f.woff2"), "font");
  return dir;
}

describe("serveDirectory", () => {
  it("serves index.html at the root with the right content type", async () => {
    const server = await serveDirectory(site());
    close = server.close;
    const response = await fetch(`${server.url}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toBe("<h1>hi</h1>");
  });

  it("serves modules and fonts with their content types", async () => {
    const server = await serveDirectory(site());
    close = server.close;
    expect((await fetch(`${server.url}/assets/a.js`)).headers.get("content-type")).toContain(
      "text/javascript",
    );
    expect((await fetch(`${server.url}/assets/f.woff2`)).headers.get("content-type")).toContain(
      "font/woff2",
    );
  });

  it("answers 404 for a missing file and refuses to leave the directory", async () => {
    const server = await serveDirectory(site());
    close = server.close;
    expect((await fetch(`${server.url}/nope.js`)).status).toBe(404);
    expect((await fetch(`${server.url}/..%2F..%2Fetc%2Fpasswd`)).status).toBe(404);
  });
});
