// The sidecar process (ADR 0028). The core starts it and owns it; stdin and stdout carry protocol v1 and
// nothing else, so every console output goes to stderr. When the core goes away (stdin ends) the sidecar exits.
import { btcDataHandlers } from "./btc-data.ts";
import { coreSign } from "./core.ts";
import { cosmosDataHandlers } from "./cosmos-data.ts";
import { evmHandlers } from "./evm.ts";
import { evmCheckHandlers } from "./evm-check.ts";
import { evmDataHandlers } from "./evm-data.ts";
import { evmFoundHandlers } from "./evm-found.ts";
import { evmSendHandlers } from "./evm-send.ts";
import { batchHandlers } from "./exchange/batch-handlers.ts";
import { fundingHandlers } from "./exchange/funding-handlers.ts";
import { exchangeHandlers } from "./exchange/handlers.ts";
import { gateHandlers } from "./net/gate.ts";
import { pluginHandlers } from "./plugins/host/handlers.ts";
import { pricesHandlers } from "./prices.ts";
import { proxyHandlers } from "./proxy/check.ts";
import { LineSplitter, Peer, PROTOCOL_VERSION } from "./rpc.ts";
import { selfCheckHandlers } from "./self-check.ts";
import { solDataHandlers } from "./sol-data.ts";
import { solFoundHandlers } from "./sol-found.ts";
import { suiDataHandlers } from "./sui-data.ts";
import { suiFoundHandlers } from "./sui-found.ts";
import { tonDataHandlers } from "./ton-data.ts";
import { tonFoundHandlers } from "./ton-found.ts";

const toStderr = (...parts: unknown[]) => {
  process.stderr.write(`${parts.map(String).join(" ")}\n`);
};
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;
console.warn = toStderr;

const toCore = (method: string, params: unknown, timeoutMs: number) =>
  peer.request(method, params, timeoutMs);
const sign = coreSign(toCore);

const peer: Peer = new Peer((line) => process.stdout.write(line), {
  ping: async () => ({ protocol: PROTOCOL_VERSION, node: process.version, pid: process.pid }),
  ...exchangeHandlers(sign),
  ...batchHandlers(sign),
  ...fundingHandlers(sign),
  ...evmHandlers(),
  ...evmDataHandlers(),
  ...evmFoundHandlers(),
  ...btcDataHandlers(),
  ...solDataHandlers(),
  ...solFoundHandlers(),
  ...tonDataHandlers(),
  ...tonFoundHandlers(),
  ...cosmosDataHandlers(),
  ...suiDataHandlers(),
  ...suiFoundHandlers(),
  ...evmSendHandlers(toCore),
  ...evmCheckHandlers(),
  ...pricesHandlers(),
  ...gateHandlers(),
  ...proxyHandlers(),
  ...pluginHandlers(toCore),
  ...selfCheckHandlers(),
});

const splitter = new LineSplitter();
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  let lines: string[];
  try {
    lines = splitter.push(chunk);
  } catch {
    process.exit(2);
  }
  for (const line of lines) void peer.receive(line);
});
process.stdin.on("end", () => process.exit(0));
