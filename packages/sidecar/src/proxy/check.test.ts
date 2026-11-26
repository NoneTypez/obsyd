// `proxy.check` of the sidecar (P05, ADR 0072) against local proxies: it reaches a target through a SOCKS5, HTTP or
// HTTPS proxy with the login and password the core gave it for this one check, and reports whether an answer came
// and how fast. A refusal of any kind is one `ok: false`; the password never shows in an answer or an error.
import { describe, expect, it } from "vitest";
import { ErrorCode, RpcFailure } from "../rpc.ts";
import { type CheckSpec, checkProxy, proxyHandlers } from "./check.ts";
import { closedPort, httpConnect, silent, socks5, TEST_CERT, target } from "./proxy.testing.ts";
import type { Scheme } from "./tunnel.ts";

const USER = { login: "user14", password: "harbor-lamp-42" };
const WRONG = { login: "user14", password: "not-the-one" };

const spec = (
  scheme: Scheme,
  port: number,
  targetUrl: string,
  creds: typeof USER | null = USER,
): CheckSpec => ({
  scheme,
  host: "127.0.0.1",
  port,
  login: creds?.login ?? null,
  password: creds?.password ?? null,
  target: targetUrl,
  timeoutMs: 2000,
});

describe("proxy.check through SOCKS5", () => {
  it("reaches the target with the login and password and asks the proxy for the host by name", async () => {
    const proxy = await socks5(USER);
    const port = await target();
    const result = await checkProxy(spec("socks5", proxy.port, `http://localhost:${port}/`));
    expect(result).toEqual({ ok: true, replyMs: expect.any(Number) });
    expect(proxy.seen.credentials).toEqual([USER]);
    expect(proxy.seen.hosts).toEqual(["localhost"]);
  });

  it("works without a login when the proxy needs none", async () => {
    const proxy = await socks5(null);
    const port = await target();
    const result = await checkProxy(spec("socks5", proxy.port, `http://localhost:${port}/`, null));
    expect(result.ok).toBe(true);
  });

  it("reports a refused login as auth", async () => {
    const proxy = await socks5(USER);
    const port = await target();
    const result = await checkProxy(spec("socks5", proxy.port, `http://localhost:${port}/`, WRONG));
    expect(result).toEqual({ ok: false, reason: "auth" });
  });

  it("reaches a TLS target through the tunnel", async () => {
    const proxy = await socks5(USER);
    const port = await target(true);
    const result = await checkProxy(spec("socks5", proxy.port, `https://localhost:${port}/`), {
      ca: TEST_CERT,
    });
    expect(result.ok).toBe(true);
  });
});

describe("proxy.check through HTTP CONNECT", () => {
  it("sends the login and password as basic proxy authorization", async () => {
    const proxy = await httpConnect(USER);
    const port = await target();
    const result = await checkProxy(spec("http", proxy.port, `http://localhost:${port}/`));
    expect(result.ok).toBe(true);
    expect(proxy.seen.credentials).toEqual([USER]);
    expect(proxy.seen.hosts).toEqual(["localhost"]);
  });

  it("reports 407 as auth", async () => {
    const proxy = await httpConnect(USER);
    const port = await target();
    const result = await checkProxy(spec("http", proxy.port, `http://localhost:${port}/`, WRONG));
    expect(result).toEqual({ ok: false, reason: "auth" });
  });

  it("speaks TLS to an https proxy, then TLS to the target inside it", async () => {
    const proxy = await httpConnect(USER, true);
    const port = await target(true);
    const result = await checkProxy(spec("https", proxy.port, `https://localhost:${port}/`), {
      ca: TEST_CERT,
    });
    expect(result.ok).toBe(true);
    expect(proxy.seen.credentials).toEqual([USER]);
  });

  it("refuses an https proxy whose certificate it cannot trust", async () => {
    const proxy = await httpConnect(USER, true);
    const port = await target();
    const result = await checkProxy(spec("https", proxy.port, `http://localhost:${port}/`));
    expect(result).toEqual({ ok: false, reason: "tls" });
  });
});

describe("proxy.check failures", () => {
  it("gives up on a silent proxy after the timeout", async () => {
    const port = await silent();
    const started = performance.now();
    const result = await checkProxy({
      ...spec("socks5", port, "http://localhost:1/"),
      timeoutMs: 300,
    });
    expect(result).toEqual({ ok: false, reason: "timeout" });
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it("reports a closed port as refused", async () => {
    const port = await closedPort();
    const result = await checkProxy(spec("http", port, "http://localhost:1/"));
    expect(result).toEqual({ ok: false, reason: "refused" });
  });

  it("reports a target the proxy cannot reach as proxy", async () => {
    const proxy = await httpConnect(USER);
    const dead = await closedPort();
    const result = await checkProxy(spec("http", proxy.port, `http://localhost:${dead}/`));
    expect(result).toEqual({ ok: false, reason: "proxy" });
  });
});

describe("proxy.check params", () => {
  const handler = proxyHandlers()["proxy.check"];
  const codeOf = async (params: unknown) => {
    try {
      await handler?.(params);
    } catch (error) {
      expect(String(error)).not.toContain(USER.password);
      return error instanceof RpcFailure ? error.code : undefined;
    }
    return undefined;
  };

  it("refuses an unknown scheme, a bad port, a bad target or a password without a login", async () => {
    const base = spec("socks5", 1080, "http://localhost:1/");
    for (const params of [
      { ...base, scheme: "ftp" },
      { ...base, port: 0 },
      { ...base, port: 70000 },
      { ...base, host: "" },
      { ...base, target: "ftp://x/" },
      { ...base, login: null },
      { ...base, timeoutMs: 0 },
      { ...base, login: "x".repeat(256) },
      null,
    ]) {
      expect(await codeOf(params)).toBe(ErrorCode.InvalidParams);
    }
  });
});

describe("SOCKS5 address of an IPv6 host", () => {
  it("expands :: to the zero words it leaves out", async () => {
    const { ipv6Bytes } = await import("./tunnel.ts");
    expect(ipv6Bytes("::1")).toEqual([...Array(15).fill(0), 1]);
    expect(ipv6Bytes("2001:db8::8:1")).toEqual([
      0x20, 1, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 1,
    ]);
    expect(ipv6Bytes("1:2:3:4:5:6:7:8")).toEqual([0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 8]);
  });
});
