import type { Connection, NetService, NetStatus, SourceStatus } from "../net-service";
import type { ScreenSelection } from "./dev-params";

// The demo sources of the reference (prototype data.js): proper names, not interface text. Times carry no zone,
// so they read as local time and the reference shows 21:42, 21:31 and 20:58 on any machine.
const NETWORKS = ["Ethereum", "Bitcoin", "Solana", "Cosmos Hub", "TON", "Sui"];
const EXCHANGES = ["Binance", "Bybit", "KuCoin", "Gate", "MEXC", "OKX"];
const SILENT_IN_PARTIAL = new Set(["Sui", "OKX"]);
const LAST_REPLY = "2026-11-13T21:42:00";
const SILENT_SINCE = "2026-11-13T21:31:00";
const OFFLINE_SINCE = "2026-11-13T20:58:00";
const CONNECTIONS: readonly string[] = ["ok", "partial", "off"];

/** The reference sets the connection with `net=`; the offline state means no connection. */
function connectionOf(dev: ScreenSelection): Connection {
  const net = dev.extra.net;
  if (net !== undefined && CONNECTIONS.includes(net)) return net as Connection;
  return dev.state === "offline" ? "off" : "ok";
}

function source(name: string, connection: Connection): SourceStatus {
  if (connection === "off") return { name, up: false, lastOk: OFFLINE_SINCE };
  if (connection === "partial" && SILENT_IN_PARTIAL.has(name)) {
    return { name, up: false, lastOk: SILENT_SINCE };
  }
  return { name, up: true, lastOk: LAST_REPLY };
}

/** The demo state of the data sources for a reference screen. */
export function stubNetStatus(dev: ScreenSelection): NetStatus {
  const connection = connectionOf(dev);
  return {
    connection,
    networks: NETWORKS.map((name) => source(name, connection)),
    exchanges: EXCHANGES.map((name) => source(name, connection)),
    // The reference has no rates group: it shows after a real refresh only (D02).
    rates: [],
    lastOk: connection === "off" ? OFFLINE_SINCE : LAST_REPLY,
  };
}

/** The stand-in data sources: the state of the screen; «Retry» changes nothing. */
export function createStubNet(dev: ScreenSelection): NetService {
  const status = stubNetStatus(dev);
  return {
    status: () => Promise.resolve(status),
    onChange: () => () => undefined,
    check: () => Promise.resolve(null),
  };
}
