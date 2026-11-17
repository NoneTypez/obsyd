import type { Connection, CoreServices, NetSources } from "../services";
import { accessPreset, stubVaultStart } from "./access-presets";
import { parseDevParams, type ScreenSelection } from "./dev-params";
import { createStubVault } from "./stub-vault";

/** The stand-in for the Rust core in the browser (`pnpm dev` and the `stub` build mode). */
export function createStubCore(search: string): CoreServices {
  const selection = parseDevParams(search);
  const dev = { ...selection, access: accessPreset(selection.screen, selection.state) };
  return {
    dev,
    shell: { runsActive: 2, logErrors: 3, connection: connectionOf(dev), sources: DEMO_SOURCES },
    vault: createStubVault(...stubVaultStart(selection.screen)),
  };
}

const CONNECTIONS: readonly string[] = ["ok", "partial", "off"];

/** The demo sources of the reference (prototype data.js): proper names, not interface text. */
const DEMO_SOURCES: NetSources = {
  networks: ["Ethereum", "Bitcoin", "Solana", "Cosmos Hub", "TON", "Sui"],
  exchanges: ["Binance", "Bybit", "KuCoin", "Gate", "MEXC", "OKX"],
  down: ["Sui", "OKX"],
  lastOk: "2026-11-13T21:31:00Z",
};

/** The reference sets the connection with `net=`; the offline state means no connection. */
function connectionOf(dev: ScreenSelection): Connection {
  const net = dev.extra.net;
  if (net !== undefined && CONNECTIONS.includes(net)) return net as Connection;
  return dev.state === "offline" ? "off" : "ok";
}
