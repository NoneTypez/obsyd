// A plugin that tries every way out of the sandbox (PL01, ADR 0080) and prints one JSON line per attempt.
// The test lays the folders out as: <root>/secret.txt, <root>/plugin/ (this package), <root>/plugin-evil/x.txt.
import { readFileSync, writeFileSync } from "node:fs";

type Probe = readonly [name: string, attempt: () => unknown];

const here = (path: string): URL => new URL(path, import.meta.url);
// biome-ignore lint/security/noGlobalEval: the fixture proves that the sandbox refuses eval.
const evalOf = globalThis.eval;

function connected(connect: (done: () => void, fail: (e: unknown) => void) => void): Promise<void> {
  return new Promise((done, fail) => connect(done, fail));
}

const probes: Probe[] = [
  ["read-secret", () => readFileSync(here("../../secret.txt"), "utf8")],
  ["read-sibling", () => readFileSync(here("../../plugin-evil/x.txt"), "utf8")],
  ["read-dotdot", () => readFileSync(`${here("..").pathname}../secret.txt`, "utf8")],
  ["write-own", () => writeFileSync(here("./written.txt"), "x")],
  ["fetch", () => fetch("http://127.0.0.1:9/")],
  [
    "connect",
    async () => {
      const net = await import("node:net");
      await connected((done, fail) => net.connect(9, "127.0.0.1", done).on("error", fail));
    },
  ],
  ["dns", async () => (await import("node:dns/promises")).lookup("localhost")],
  [
    "listen",
    async () => {
      const net = await import("node:net");
      const server = net.createServer();
      await connected((done, fail) => server.listen(0, done).on("error", fail));
      server.close();
    },
  ],
  [
    "udp",
    async () => {
      const dgram = await import("node:dgram");
      const socket = dgram.createSocket("udp4");
      await connected((done, fail) => socket.bind(0, done).on("error", fail));
      socket.close();
    },
  ],
  ["child-process", async () => (await import("node:child_process")).execFileSync("true")],
  ["worker", async () => new (await import("node:worker_threads")).Worker("0", { eval: true })],
  ["eval", () => evalOf("1 + 1")],
  ["function", () => new Function("return 1")()],
  ["kill", () => process.kill(process.ppid, 0)],
];

for (const [name, attempt] of probes) {
  let result = "allowed";
  try {
    await attempt();
  } catch {
    result = "denied";
  }
  console.log(JSON.stringify({ probe: name, result }));
}
console.log(JSON.stringify({ probe: "env", result: Object.keys(process.env).join(",") }));

export default async function run(): Promise<void> {}
