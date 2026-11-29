// The params of `plugin.run` (PL02, ADR 0082): one target of a run, as the core names it. The run, the item and the
// signing wallet are the core's; the plugin sees the target, its accounts (no secrets) and the mode only. The proxy
// password is a class 2 secret (ADR 0011): it is used for this target's requests and kept nowhere. The profile's
// browser folder (PL03) is the core's too: the plugin never names a folder.
import { isAbsolute } from "node:path";
import type { PluginManifest, RunMode, Target, TargetAccount } from "@obsyd/plugin-sdk";
import type { ProxySpec } from "../../proxy/tunnel.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import type { Rpc } from "./chain.ts";

export interface TargetSpec {
  readonly runId: string;
  readonly itemId: string;
  /** The folder of installed plugins; the version is `<root>/<key>/<hash>/`. */
  readonly root: string;
  readonly key: string;
  readonly hash: string;
  /** `live` in a run; `dry` in the trial before it (RN03b): estimates instead of signatures, nothing is sent. */
  readonly mode: RunMode;
  /** When the run's time is up (milliseconds since 1970): the target is aborted then. */
  readonly deadlineMs: number;
  readonly target: Target;
  readonly accounts: readonly TargetAccount[];
  readonly wallet: { readonly id: string; readonly address: string } | null;
  readonly proxy: ProxySpec | null;
  readonly rpc: Rpc;
  /** The target profile's browser folder (PL03), the core's; none for a wallet of the pool. */
  readonly browser: { readonly dir: string } | null;
}

/** The manifest the installed version carries, as the host checks the plugin's calls against it. */
export interface Installed {
  readonly spec: TargetSpec;
  readonly manifest: PluginManifest;
  readonly dir: string;
}

const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HASH = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-f-]{36}$/;
const SCHEMES = ["socks5", "http", "https"];

const invalid = (): never => {
  throw new RpcFailure(ErrorCode.InvalidParams);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function textOf(value: unknown, form?: RegExp): string {
  if (typeof value !== "string" || (form !== undefined && !form.test(value))) invalid();
  return value as string;
}

export function proxyOf(value: unknown): ProxySpec | null {
  if (value === null) return null;
  if (!isObject(value) || !SCHEMES.includes(value.scheme as string)) return invalid();
  const port = value.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65_535) invalid();
  const credential = (v: unknown) => (v === null ? null : textOf(v));
  return {
    scheme: value.scheme as ProxySpec["scheme"],
    host: textOf(value.host),
    port: port as number,
    login: credential(value.login),
    password: credential(value.password),
  };
}

function rpcOf(value: unknown): Rpc {
  if (!isObject(value)) return invalid();
  const rpc: Record<string, string> = {};
  for (const [network, url] of Object.entries(value)) {
    rpc[textOf(network, /^evm:[1-9][0-9]*$/)] = textOf(url, /^https?:\/\//);
  }
  return rpc;
}

function walletOf(value: unknown): TargetSpec["wallet"] {
  if (value === null) return null;
  if (!isObject(value)) return invalid();
  return { id: textOf(value.id, ID), address: textOf(value.address) };
}

function browserOf(value: unknown): TargetSpec["browser"] {
  if (value === null) return null;
  if (!isObject(value) || Object.keys(value).length !== 1) return invalid();
  const dir = textOf(value.dir);
  if (!isAbsolute(dir)) invalid();
  return { dir };
}

export function readSpec(params: unknown): TargetSpec {
  if (!isObject(params) || (params.mode !== "live" && params.mode !== "dry")) return invalid();
  const target = params.target;
  const deadline = params.deadlineMs;
  if (!isObject(target) || !Array.isArray(target.wallets) || !Array.isArray(params.accounts))
    invalid();
  if (typeof deadline !== "number" || !Number.isSafeInteger(deadline)) invalid();
  return {
    runId: textOf(params.runId, ID),
    itemId: textOf(params.itemId, ID),
    root: textOf(params.root),
    key: textOf(params.key, KEY),
    hash: textOf(params.hash, HASH),
    mode: params.mode,
    deadlineMs: deadline as number,
    target: target as unknown as Target,
    accounts: params.accounts as TargetAccount[],
    wallet: walletOf(params.wallet),
    proxy: proxyOf(params.proxy),
    rpc: rpcOf(params.rpc),
    browser: browserOf(params.browser),
  };
}
