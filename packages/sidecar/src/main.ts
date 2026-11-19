// The sidecar process (ADR 0028). The core starts it and owns it; stdin and stdout carry protocol v1 and
// nothing else, so every console output goes to stderr. When the core goes away (stdin ends) the sidecar exits.
import { coreSign } from "./core.ts";
import { evmHandlers } from "./evm.ts";
import { evmDataHandlers } from "./evm-data.ts";
import { pricesHandlers } from "./prices.ts";
import { LineSplitter, Peer, PROTOCOL_VERSION } from "./rpc.ts";
import { spikeHandlers } from "./spike.ts";

const toStderr = (...parts: unknown[]) => {
  process.stderr.write(`${parts.map(String).join(" ")}\n`);
};
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;
console.warn = toStderr;

const sign = coreSign((method, params, timeoutMs) => peer.request(method, params, timeoutMs));

const peer: Peer = new Peer((line) => process.stdout.write(line), {
  ping: async () => ({ protocol: PROTOCOL_VERSION, node: process.version, pid: process.pid }),
  ...spikeHandlers(sign),
  ...evmHandlers(),
  ...evmDataHandlers(),
  ...pricesHandlers(),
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
