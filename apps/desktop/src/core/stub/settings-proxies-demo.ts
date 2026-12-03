import type { ProxyState } from "../profiles-service";
import { rng } from "./project-progress-demo";

// The proxies of the settings reference (S03), as prototype/data.js builds `proxyList` (`PX`, `pxLong`, `pxMany`;
// `settings-proxies-demo.test.ts` runs the prototype and compares). `users` is the prototype's count of profiles.

export interface DemoProxy {
  id: string;
  scheme: string;
  host: string;
  port: number;
  state: ProxyState;
  replyMs: number | null;
  users: number;
}

type Row = [string, string, string, number, ProxyState, number, number];

const PX: Row[] = [
  ["px1", "socks5", "198.51.100.24", 1080, "ok", 182, 6],
  ["px2", "socks5", "198.51.100.31", 1080, "ok", 240, 5],
  ["px3", "http", "203.0.113.8", 8080, "fail", 0, 3],
  ["px4", "socks5", "203.0.113.52", 1080, "ok", 310, 4],
  ["px5", "socks5", "198.51.100.77", 1080, "ok", 205, 5],
  ["px6", "socks5", "198.51.100.90", 1080, "unchecked", 0, 3],
  ["px7", "socks5", "203.0.113.12", 1080, "ok", 271, 4],
  ["px8", "https", "203.0.113.60", 443, "ok", 198, 0],
  ["px9", "http", "198.51.100.140", 3128, "ok", 226, 12],
];

const LONG_HOSTS = [
  "residential-gateway-eu-central-1.proxy-provider.example",
  "rotating-mobile-pool-us-east-2.proxy-provider.example",
  "dedicated-datacenter-frankfurt-07.proxy-provider.example",
];

const SCHEMES = ["socks5", "socks5", "http", "https"];
const PORTS = [1080, 8080, 3128, 443];
const STATES: ProxyState[] = ["ok", "ok", "ok", "ok", "fail", "unchecked"];

function row([id, scheme, host, port, state, ms, users]: Row): DemoProxy {
  return { id, scheme, host, port, state, replyMs: state === "ok" ? ms : null, users };
}

function many(): DemoProxy[] {
  return Array.from({ length: 180 }, (_, i) => {
    const r = rng(9500 + i);
    const state = STATES[i % 6] as ProxyState;
    const host = (i % 2 ? "203.0.113." : "198.51.100.") + (1 + (i % 250));
    const ms = state === "ok" ? Math.round(120 + r() * 400) : 0;
    const users = Math.round(r() * 3);
    const scheme = SCHEMES[i % 4] as string;
    return row([`pxm${i}`, scheme, host, PORTS[i % 4] as number, state, ms, users]);
  });
}

/** The proxies of a reference state of the settings' proxies tab. */
export function demoSettingsProxies(size: "normal" | "long" | "many"): DemoProxy[] {
  if (size === "many") return many();
  const list = PX.map(row);
  if (size === "normal") return list;
  return list.map((p, i) => (i < LONG_HOSTS.length ? { ...p, host: LONG_HOSTS[i] as string } : p));
}
