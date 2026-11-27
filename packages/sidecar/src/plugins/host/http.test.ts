// `ctx.http.fetch` on the host (PL02, ADR 0080 p. 8, ADR 0082): https only, a host of the manifest only, through
// the profile's proxy when it has one and never directly then, bodies and times within their bounds.
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { closedPort, socks5, TEST_CERT, TEST_KEY } from "../../proxy/proxy.testing.ts";
import { type HttpScope, httpFetch } from "./http.ts";

const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

/** An https server on the loopback that answers with what it was asked, or with `body`. */
async function site(body?: string): Promise<number> {
  const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => {
      text += chunk.toString();
    });
    request.on("end", () => {
      response.writeHead(201, { "X-Seen": "yes", "Set-Cookie": ["a=1", "b=2"] });
      response.end(
        body ??
          JSON.stringify({
            method: request.method,
            url: request.url,
            host: request.headers.host,
            custom: request.headers["x-custom"],
            text,
          }),
      );
    });
  });
  closers.push(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

const USER = { login: "user14", password: "harbor-lamp-42" };

function scope(overrides: Partial<HttpScope> = {}): HttpScope {
  return {
    hosts: ["localhost"],
    proxy: null,
    signal: new AbortController().signal,
    ca: TEST_CERT,
    ...overrides,
  };
}

async function refusalOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("httpFetch", () => {
  it("sends the request directly when the target has no proxy and gives status, headers and body", async () => {
    const port = await site();
    const reply = await httpFetch(
      {
        url: `https://localhost:${port}/drop?a=1`,
        method: "POST",
        headers: { "X-Custom": "1" },
        body: "hello",
      },
      scope(),
    );
    expect(reply.status).toBe(201);
    expect(reply.headers["x-seen"]).toBe("yes");
    expect(reply.headers["set-cookie"]).toBe("a=1, b=2");
    expect(JSON.parse(reply.body)).toEqual({
      method: "POST",
      url: "/drop?a=1",
      host: `localhost:${port}`,
      custom: "1",
      text: "hello",
    });
  });

  it("goes through the profile's proxy, which gets the host by name", async () => {
    const port = await site();
    const proxy = await socks5(USER);
    const reply = await httpFetch(
      { url: `https://localhost:${port}/` },
      scope({ proxy: { scheme: "socks5", host: "127.0.0.1", port: proxy.port, ...USER } }),
    );
    expect(reply.status).toBe(201);
    expect(proxy.seen.hosts).toEqual(["localhost"]);
  });

  it("refuses when the proxy does not answer, and never sends the request directly", async () => {
    const port = await site();
    const dead = await closedPort();
    const code = await refusalOf(
      httpFetch(
        { url: `https://localhost:${port}/` },
        scope({
          proxy: { scheme: "socks5", host: "127.0.0.1", port: dead, login: null, password: null },
        }),
      ),
    );
    expect(code).toBe("proxy");
  });

  it.each([
    ["http://localhost/", "hostNotAllowed"],
    ["https://example.org/", "hostNotAllowed"],
    ["https://localhost.evil.org/", "hostNotAllowed"],
    ["https://user:pass@localhost/", "invalid"],
    ["not a url", "invalid"],
  ])("refuses %s before anything leaves", async (url, expected) => {
    expect(await refusalOf(httpFetch({ url }, scope()))).toBe(expected);
  });

  it("takes subdomains of a wildcard host but not the host itself", async () => {
    const hosts = ["*.example.org"];
    expect(await refusalOf(httpFetch({ url: "https://example.org/" }, scope({ hosts })))).toBe(
      "hostNotAllowed",
    );
    const port = await closedPort();
    expect(
      await refusalOf(httpFetch({ url: `https://api.example.org:${port}/` }, scope({ hosts }))),
    ).not.toBe("hostNotAllowed");
  });

  it.each([
    [{ method: "TRACE" }],
    [{ headers: { Host: "evil.org" } }],
    [{ headers: { "Proxy-Authorization": "x" } }],
    [{ headers: { "X-A": "a\r\nb" } }],
    [{ body: "x".repeat(512 * 1024 + 1) }],
    [{ timeoutMs: 60_001 }],
    [{ timeoutMs: 0 }],
  ])("refuses a request out of its bounds: %j", async (extra) => {
    const port = await site();
    expect(
      await refusalOf(httpFetch({ url: `https://localhost:${port}/`, ...extra }, scope())),
    ).toBe("invalid");
  });

  it("refuses an account's token when the host has no way to ask the core for it", async () => {
    const port = await site();
    const request = { url: `https://localhost:${port}/`, auth: { account: "discord" } };
    expect(await refusalOf(httpFetch(request, scope()))).toBe("notAllowed");
  });

  it("fails a body longer than 512 KiB", async () => {
    const port = await site("y".repeat(512 * 1024 + 1));
    expect(await refusalOf(httpFetch({ url: `https://localhost:${port}/` }, scope()))).toBe(
      "invalid",
    );
  });

  it("fails a site that does not answer as network, and an aborted run as stopped", async () => {
    const dead = await closedPort();
    expect(await refusalOf(httpFetch({ url: `https://localhost:${dead}/` }, scope()))).toBe(
      "network",
    );
    const port = await site();
    const abort = new AbortController();
    abort.abort();
    expect(
      await refusalOf(
        httpFetch({ url: `https://localhost:${port}/` }, scope({ signal: abort.signal })),
      ),
    ).toBe("stopped");
  });

  it("does not trust a certificate the system does not", async () => {
    const port = await site();
    const code = await refusalOf(
      httpFetch({ url: `https://localhost:${port}/` }, scope({ ca: undefined })),
    );
    expect(code).toBe("network");
  });
});
