import type {
  NetworkSourceRow_Serialize as NetworkSourceRow,
  SourceDetail_Serialize as SourceDetail,
  SourceDetails_Serialize as SourceDetails,
} from "../bindings";

// The reference's networks and data sources (prototype `networkSettings`, `sourceStatus`): six networks of the
// reference and its two own EVM networks, Sui at its limit (429), OKX rejecting the signature, BingX and HTX not
// connected. Times are zone-less, so the screenshots show the reference's clock in any zone.
const NOW = "2026-11-13T21:42:00";
const LAST_OK = "2026-11-13T21:31:00";
const LAST_OK_OFFLINE = "2026-11-13T20:58:00";

/** The key the reference shows for Ethereum (a fictional Alchemy key). check:secrets-allow */
export const DEMO_SOURCE_KEY = "alk-demo-7Hq2-Zr41-Vm8x-Pt03";
/** How long the reference's check of a source takes. */
export const DEMO_CHECK_MS = 118;

type Net = [network: string, name: string, rpc: string, service: string, ms: number, own?: number];
const NETWORKS: Net[] = [
  ["evm:1", "Ethereum", "https://eth-mainnet.g.alchemy.example/v2", "Alchemy", 96],
  ["bitcoin", "Bitcoin", "", "", 143],
  ["solana", "Solana", "https://mainnet.helius-rpc.example", "Helius", 74],
  ["cosmos", "Cosmos Hub", "", "", 210],
  ["ton", "TON", "", "", 188],
  ["sui", "Sui", "", "", 0],
  ["evm:42161", "Arbitrum One", "https://rpc.arbitrum.example", "", 128, 42161],
  ["evm:8453", "Base", "https://rpc.base.example", "", 141, 8453],
];

const LONG_RPC: Record<string, string> = {
  "evm:1":
    "https://eth-mainnet.g.alchemy.example/v2/private-endpoint-for-farm-batches-eu-central-1-primary-region",
  solana:
    "https://mainnet.helius-rpc.example/?cluster=mainnet-beta&region=eu-central-1&tier=dedicated-low-latency",
  "evm:42161": "https://rpc.arbitrum.example/private/sequencer/eu-central-1/farm-batches/v1",
};
const LONG_ARBITRUM = "Arbitrum One · private sequencer endpoint for farm batches, EU region";

/** The networks tab of the reference: `long` has long addresses and a long name of an own network. */
export function demoNetworkSources(size: "normal" | "long"): NetworkSourceRow[] {
  return NETWORKS.map(([network, name, rpc, service, , own]) => {
    const long = size === "long";
    return {
      network,
      name: long && network === "evm:42161" ? LONG_ARBITRUM : name,
      ownChainId: own ?? null,
      mode: rpc === "" ? "default" : "custom",
      rpcUrl: rpc === "" ? null : long ? (LONG_RPC[network] ?? rpc) : rpc,
      service: service === "" ? null : service,
      keySet: service !== "",
    };
  });
}

// Requests a minute used and allowed (prototype `SRC_NET` and the exchanges' limits).
const NET_USE: Record<string, [number, number]> = {
  Ethereum: [41, 300],
  Bitcoin: [12, 30],
  Solana: [58, 100],
  "Cosmos Hub": [9, 30],
  TON: [14, 30],
  Sui: [30, 30],
};
type Ex = [name: string, ms: number, used: number, limit: number, state: "ok" | "down" | "off"];
const EXCHANGES: Ex[] = [
  ["Binance", 142, 380, 1200, "ok"],
  ["Bybit", 118, 96, 600, "ok"],
  ["KuCoin", 205, 44, 300, "ok"],
  ["Gate", 187, 31, 200, "ok"],
  ["MEXC", 231, 22, 120, "ok"],
  ["OKX", 0, 0, 600, "down"],
  ["BingX", 0, 0, 0, "off"],
  ["HTX", 0, 0, 0, "off"],
];

function detail(name: string, network: string | null, up: boolean, ms: number): SourceDetail {
  return {
    name,
    network,
    up,
    replyMs: up ? ms : null,
    lastOk: up ? NOW : LAST_OK,
    reason: null,
    used: null,
    limit: null,
  };
}

/**
 * The data sources of the reference; `offline` is the state without any network (`net=off`). The reference's
 * networks tab shows its two own networks answering while its data sources tab lists six networks: `withOwn` gives
 * the networks tab all eight.
 */
export function demoSourceDetails(offline: boolean, withOwn = false): SourceDetails {
  const networks = NETWORKS.slice(0, withOwn ? 8 : 6).map(([network, name, , , ms]) => {
    const [used, limit] = NET_USE[name] ?? [0, 100];
    const up = name !== "Sui";
    return { ...detail(name, network, up, ms), used, limit, reason: up ? null : ("rate" as const) };
  });
  const exchanges = EXCHANGES.map(([name, ms, used, limit, state]): SourceDetail => {
    if (state === "off") return { ...detail(name, null, false, 0), lastOk: null };
    const up = state === "ok";
    return { ...detail(name, null, up, ms), used, limit, reason: up ? null : "sign" };
  });
  const rates = [{ ...detail("DefiLlama", null, true, 88), used: 6, limit: 60 }];
  if (offline) {
    const quiet = (row: SourceDetail): SourceDetail =>
      row.lastOk === null ? row : { ...row, up: false, replyMs: null, lastOk: LAST_OK_OFFLINE };
    return {
      connection: "off",
      networks: networks.map(quiet),
      exchanges: exchanges.map(quiet),
      rates: rates.map(quiet),
      lastOk: LAST_OK_OFFLINE,
    };
  }
  return { connection: "partial", networks, exchanges, rates, lastOk: NOW };
}

/** The reply of a network's check in the reference: Sui is at its limit. */
export function demoCheck(network: string): number | null {
  const net = NETWORKS.find(([key]) => key === network);
  return net === undefined || net[0] === "sui" ? null : net[4];
}
