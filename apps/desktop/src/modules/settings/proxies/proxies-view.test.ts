import { describe, expect, it } from "vitest";
import type { ProxyRow } from "../../../core/proxies-service";
import { filterProxies, usedBy } from "./proxies-view";

const row = (
  id: string,
  scheme: string,
  host: string,
  port: number,
  profiles: number,
): ProxyRow => ({
  id,
  scheme,
  host,
  port,
  state: "ok",
  replyMs: 182,
  profiles,
});

const ROWS = [
  row("px1", "socks5", "198.51.100.24", 1080, 6),
  row("px3", "http", "203.0.113.8", 8080, 3),
  row("px8", "https", "Gateway.Example", 443, 0),
];

describe("the proxies tab's list (ST-05)", () => {
  it("finds a proxy by its host, scheme or port, case aside", () => {
    expect(filterProxies(ROWS, "").map((r) => r.id)).toEqual(["px1", "px3", "px8"]);
    expect(filterProxies(ROWS, " 203.0 ").map((r) => r.id)).toEqual(["px3"]);
    expect(filterProxies(ROWS, "HTTP").map((r) => r.id)).toEqual(["px3", "px8"]);
    expect(filterProxies(ROWS, "gateway").map((r) => r.id)).toEqual(["px8"]);
    expect(filterProxies(ROWS, "8080").map((r) => r.id)).toEqual(["px3"]);
  });

  it("counts the profiles that use a proxy", () => {
    expect(usedBy(ROWS)).toBe(9);
  });
});
