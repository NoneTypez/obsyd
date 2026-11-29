// Test helpers of the plugin browser (PL03): one https site on the loopback that answers for `x.com` and
// `forms.example.org` with the test certificate (`fixtures/plugins-tls/browser.*`), the public key the browser of the
// tests trusts it by, a profile folder, and the pool of those tests. The site has a form (a name, a login, a password
// and a plain field), the page it answers a sent form with (it repeats only the name), a video, and a cookie that
// tells a known browser from a new one.
import { createHash, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { BrowserPool } from "./pool.ts";

const TLS = new URL("../../../test/fixtures/plugins-tls/", import.meta.url);
const CERT = readFileSync(new URL("browser.cert.pem", TLS), "utf8");
const KEY = readFileSync(new URL("browser.key.pem", TLS), "utf8");
const SITE_HOSTS = ["x.com", "forms.example.org"];
const CLIP = readFileSync(new URL("../../../test/fixtures/browser/clip.webm", import.meta.url));

/** The SHA-256 of the test certificate's public key, as `--ignore-certificate-errors-spki-list` takes it. */
export const BROWSER_SPKI = createHash("sha256")
  .update(new X509Certificate(CERT).publicKey.export({ type: "spki", format: "der" }))
  .digest("base64");

const FORM = `<!doctype html><title>Form</title>
<form method="post" action="/submit">
<input id="name" name="name"><input id="login" name="login">
<input id="password" name="password" type="password"><input id="plain" name="plain">
<button id="send" type="submit">Send</button></form>`;

const VIDEO = `<!doctype html><title>Video</title><video id="clip" src="/clip.webm" loop></video>
<p id="still">not a video</p>`;

/** What the site got: each request's host and path, and the fields of each sent form. */
export interface Seen {
  readonly requests: { host: string; path: string }[];
  readonly forms: Record<string, string>[];
}

function page(response: ServerResponse, html: string, headers: Record<string, string> = {}) {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8", ...headers });
  response.end(html);
}

function answer(request: IncomingMessage, response: ServerResponse, seen: Seen, body: string) {
  const path = request.url ?? "/";
  if (path === "/submit") {
    const fields = Object.fromEntries(new URLSearchParams(body));
    seen.forms.push(fields);
    page(response, `<!doctype html><p id="result">thanks ${fields.name ?? ""}</p>`);
  } else if (path === "/clip.webm") {
    response.writeHead(200, { "content-type": "video/webm", "content-length": CLIP.length });
    response.end(CLIP);
  } else if (path === "/away") {
    response.writeHead(302, { location: "https://x.com/form" });
    response.end();
  } else if (path === "/video") page(response, VIDEO);
  else if (path === "/visit") {
    page(response, "<p id=visit>ok</p>", {
      "set-cookie": "visit=1; Secure; Max-Age=3600; Path=/",
    });
  } else if (path === "/whoami") {
    const known = (request.headers.cookie ?? "").includes("visit=1");
    page(response, `<p id="who">${known ? "known" : "new"}</p>`);
  } else page(response, FORM);
}

const servers: { close(): void }[] = [];
const pools: BrowserPool[] = [];
afterEach(async () => {
  for (const pool of pools.splice(0)) await pool.closeAll();
  for (const server of servers.splice(0)) server.close();
});

/** The site on a free port of the loopback; every host name reaches it through the test proxy. */
export async function browserSite(): Promise<{ port: number; seen: Seen }> {
  const seen: Seen = { requests: [], forms: [] };
  const server = createServer({ key: KEY, cert: CERT }, (request, response) => {
    const host = request.headers.host ?? "";
    // The browser's own background requests (its connectivity check) reach the test proxy too.
    if (!SITE_HOSTS.includes(host)) {
      response.writeHead(404).end();
      return;
    }
    seen.requests.push({ host, path: request.url ?? "" });
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
    });
    request.on("end", () => answer(request, response, seen, body));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, seen };
}

/** A new, empty profile folder. */
export function profileDir(): string {
  return join(realpathSync(mkdtempSync(join(tmpdir(), "obsyd-browser-"))), "profile");
}

/** A pool whose browsers trust the test site's certificate; closed after each test. */
export function testPool(): BrowserPool {
  const pool = new BrowserPool({ trust: [BROWSER_SPKI] });
  pools.push(pool);
  return pool;
}
