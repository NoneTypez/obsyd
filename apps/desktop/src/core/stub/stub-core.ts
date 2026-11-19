import type { ActiveRun, Connection, CoreServices, NetSources } from "../services";
import { accessPreset, stubVaultStart } from "./access-presets";
import { parseDevParams, type ScreenSelection } from "./dev-params";
import { createStubExport } from "./stub-export";
import { createStubVault } from "./stub-vault";

/** The stand-in for the Rust core in the browser (`pnpm dev` and the `stub` build mode). */
export function createStubCore(search: string): CoreServices {
  const selection = parseDevParams(search);
  const dev = { ...selection, access: accessPreset(selection.screen, selection.state) };
  return {
    dev,
    export: createStubExport(selection.state),
    shell: {
      runsActive: DEMO_RUNS.length,
      logErrors: 3,
      connection: connectionOf(dev),
      sources: DEMO_SOURCES,
      runs: DEMO_RUNS,
    },
    vault: createStubVault(...stubVaultStart(selection.screen, selection.state)),
  };
}

/** The two runs of the reference (prototype data.js): proper names and fictional figures. */
const DEMO_RUNS: ActiveRun[] = [
  {
    id: "r1",
    project: "Nebula L2",
    plugin: "claim",
    done: 62,
    total: 100,
    spentCents: 41200n,
    limitCents: 80000n,
    minutesLeft: 84,
  },
  {
    id: "r2",
    project: "Helix Lend",
    plugin: "daily",
    done: 38,
    total: 50,
    spentCents: 9600n,
    limitCents: 30000n,
    minutesLeft: 310,
  },
];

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
