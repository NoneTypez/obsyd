// The `ctx` a plugin gets (PL02, ADR 0082): every call is a request on the channel, which the host checks against
// the manifest, the run and its limits. The target, the mode and the accounts come with `start`; nothing the
// plugin passes chooses another target or run. `ctx.signal` aborts when the host says `abort`. An exchange adapter
// (E09) starts with its operation instead and gets only `ctx.exchange.request`. A page of `ctx.browser` (PL03) is a
// number the host gave; its methods name it, and the host serves only the pages of this target.
import type {
  AdapterContext,
  AdapterOperation,
  BrowserPage,
  PluginContext,
  RunMode,
  StepResult,
  Target,
  TargetAccount,
} from "@obsyd/plugin-sdk";
import type { Channel } from "./channel.ts";

export interface Start {
  readonly target: Target;
  readonly accounts: readonly TargetAccount[];
  readonly mode: RunMode;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export interface AdapterStart {
  readonly operation: AdapterOperation;
}

/** The params of an adapter's `start`, or null when they are not one. */
export function readAdapterStart(params: unknown): AdapterStart | null {
  if (!isObject(params) || "target" in params) return null;
  const { operation } = params;
  return operation === "checkKey" || operation === "balances" ? { operation } : null;
}

export function adapterContextOf(
  start: AdapterStart,
  channel: Channel,
  signal: AbortSignal,
): AdapterContext {
  return Object.freeze({
    operation: start.operation,
    signal,
    exchange: Object.freeze({
      request: (request) => channel.request("adapter.request", request),
    } as AdapterContext["exchange"]),
  });
}

/** The params of `start`, or null when they are not one. */
export function readStart(params: unknown): Start | null {
  if (!isObject(params) || !isObject(params.target)) return null;
  const { target, accounts, mode } = params;
  const kindOk = target.kind === "profile" || target.kind === "wallet";
  if (!kindOk || !Array.isArray(target.wallets) || !Array.isArray(accounts)) return null;
  if (mode !== "live" && mode !== "dry") return null;
  return { target: target as unknown as Target, accounts: accounts as TargetAccount[], mode };
}

type Ask = (method: string, params: unknown) => Promise<unknown>;

/** A page of the target's browser (PL03): each method is one host call `browser.<method>` naming the page. */
function pageOf(ask: Ask, page: number): BrowserPage {
  const on = (method: string, params: object = {}) => ask(`browser.${method}`, { page, ...params });
  const done = async (method: string, params: object = {}) => {
    await on(method, params);
  };
  return Object.freeze({
    goto: (url: string) => done("goto", { url }),
    click: (selector: string) => done("click", { selector }),
    fill: (selector: string, text: string) => done("fill", { selector, text }),
    fillAccount: (selector: string, account: string, field: string, login?: string) =>
      done("fillAccount", { selector, account, field, ...(login === undefined ? {} : { login }) }),
    text: async (selector: string) => String(await on("text", { selector })),
    waitFor: (selector: string, timeoutMs?: number) =>
      done("waitFor", { selector, ...(timeoutMs === undefined ? {} : { timeoutMs }) }),
    play: (selector: string, seconds: number) => done("play", { selector, seconds }),
    close: () => done("close"),
  } as BrowserPage);
}

function browserOf(ask: Ask): PluginContext["browser"] {
  return Object.freeze({
    open: async () => {
      const { page } = (await ask("browser.open", {})) as { page: number };
      return pageOf(ask, page);
    },
  });
}

/** A copy the plugin may change without changing what the host keeps. */
function copy<T>(value: T): T {
  return structuredClone(value);
}

export function contextOf(start: Start, channel: Channel, signal: AbortSignal): PluginContext {
  const ask = (method: string, params: unknown) => channel.request(method, params);
  const accounts = copy(start.accounts);
  return Object.freeze({
    target: Object.freeze(copy(start.target)),
    mode: start.mode,
    signal,
    sign: {
      evm: (transaction) => ask("sign.evm", transaction),
      evmMessage: (text) => ask("sign.evmMessage", { text }),
    } as PluginContext["sign"],
    chain: {
      evm: {
        call: (request) => ask("chain.evm.call", request),
        balance: (request) => ask("chain.evm.balance", request),
        receipt: (request) => ask("chain.evm.receipt", request),
      },
    } as PluginContext["chain"],
    http: { fetch: (request) => ask("http.fetch", request) } as PluginContext["http"],
    browser: browserOf(ask),
    account: { list: async () => copy(accounts) },
    exchange: {
      balances: (exchange) => ask("exchange.balances", { exchange }),
      depositAddress: (exchange, network) => ask("exchange.depositAddress", { exchange, network }),
    } as PluginContext["exchange"],
    log: {
      step: async (step: string, result: StepResult) => {
        await ask("log.step", { step, result });
      },
    },
  });
}
