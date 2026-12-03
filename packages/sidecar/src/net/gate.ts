/**
 * The request gate (S02, ADR 0097): every request for data the sidecar sends — node RPC, explorers, Esplora,
 * toncenter, Sui, Cosmos, prices, exchanges — passes it, per host. It keeps each host under its own budget of
 * requests a minute (below the limits the services publish, so a farm of many wallets is not banned), waits out a
 * refusal (429, or 503 with `Retry-After`) for the time the host names or for a doubling back-off, and refuses at once instead of waiting
 * longer than a refresh may. It counts what it lets through, by host only: a key in a path or a query never leaves.
 */

const MINUTE_MS = 60_000;
const FIRST_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 60_000;
/** The longest back-off a request waits out; a host refusing for longer refuses it at once (`RateLimited`). */
export const MAX_WAIT_MS = 30_000;

export interface Budget {
  perMinute: number;
}

/** A request the gate would have to hold longer than it may: the host is over its budget or refusing. */
export class RateLimited extends Error {
  readonly host: string;

  constructor(host: string) {
    super("rate limited");
    this.host = host;
  }
}

export interface HostUsage {
  host: string;
  used: number;
  /** `null` for a host without a limit (this machine). */
  limit: number | null;
  /** Until when the host is backed off after a refusal (ms since the epoch). */
  limitedUntil: number | null;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

// Our own budgets, below what each service publishes or tolerates without a key; a host of a paid RPC service
// (an own source with an API key, S02) gets more. Matched by the end of the host name.
const BUDGETS: readonly [suffix: string, perMinute: number][] = [
  ["api.mainnet-beta.solana.com", 50],
  ["toncenter.com", 50],
  ["publicnode.com", 240],
  ["coins.llama.fi", 60],
  ["mempool.space", 120],
  ["graphql.mainnet.sui.io", 120],
  ["blockscout.com", 150],
  ["explorer.optimism.io", 150],
  ["alchemy.com", 600],
  ["infura.io", 600],
  ["helius-rpc.com", 300],
  ["ankr.com", 300],
  ["drpc.org", 300],
  ["quiknode.pro", 300],
  ["binance.com", 600],
  ["bybit.com", 300],
  ["okx.com", 300],
  ["kucoin.com", 200],
  ["gateio.ws", 150],
  ["gate.io", 150],
  ["mexc.com", 120],
  ["bingx.com", 120],
  ["huobi.pro", 120],
  ["htx.com", 120],
];
const UNKNOWN_PER_MINUTE = 60;

/** The budget of a host: unlimited on this machine, the table's otherwise, small for a host it does not know. */
export function budgetOf(authority: string): Budget {
  // The gate counts `host:port`; the budget belongs to the host name.
  const host = authority.replace(/:\d+$/, "");
  if (LOOPBACK.has(host)) return { perMinute: Number.POSITIVE_INFINITY };
  const hit = BUDGETS.find(([suffix]) => host === suffix || host.endsWith(`.${suffix}`));
  return { perMinute: hit ? hit[1] : UNKNOWN_PER_MINUTE };
}

interface HostState {
  sent: number[];
  limitedUntil: number;
  refusals: number;
}

export interface GateOptions {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  budget?: (host: string) => Budget;
  maxWaitMs?: number;
  /** A random share (0–1) of a back-off added to it, so many wallets do not come back at the same moment. */
  jitter?: () => number;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** How long a refusing host asks to wait: `Retry-After` (seconds or a date), Blockscout's reset (ms), else none. */
function askedWait(response: Response, now: number): number | null {
  const retry = response.headers.get("retry-after");
  if (retry !== null) {
    const seconds = Number(retry);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const date = Date.parse(retry);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  return Number.isFinite(reset) && reset > 0 ? reset : null;
}

export class HostGate {
  private readonly hosts = new Map<string, HostState>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly budget: (host: string) => Budget;
  private readonly maxWaitMs: number;
  private readonly jitter: () => number;

  constructor(options: GateOptions = {}) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? realSleep;
    this.budget = options.budget ?? budgetOf;
    this.maxWaitMs = options.maxWaitMs ?? MAX_WAIT_MS;
    this.jitter = options.jitter ?? Math.random;
  }

  private state(host: string): HostState {
    let state = this.hosts.get(host);
    if (!state) {
      state = { sent: [], limitedUntil: 0, refusals: 0 };
      this.hosts.set(host, state);
    }
    return state;
  }

  /** Takes a turn for the host: waits for room in its minute and for its back-off, or refuses. */
  async acquire(host: string): Promise<void> {
    const state = this.state(host);
    const now = this.now();
    state.sent = state.sent.filter((at) => at > now - MINUTE_MS);
    const { perMinute } = this.budget(host);
    const full = state.sent.length >= perMinute;
    const roomAt = full ? (state.sent[state.sent.length - perMinute] ?? now) + MINUTE_MS : now;
    // A back-off longer than a refresh may wait refuses at once; our own budget only queues the request.
    if (state.limitedUntil - now > this.maxWaitMs) throw new RateLimited(host);
    const at = Math.max(now, roomAt, state.limitedUntil);
    // The turn is reserved before the wait, so requests started together queue instead of crowding one slot.
    state.sent.push(at);
    if (at > now) await this.sleep(at - now);
  }

  /** Learns from an answer: a refusal backs the host off, anything else ends a run of refusals. */
  record(host: string, response: Response): boolean {
    const state = this.state(host);
    // A 503 is a refusal only when it names a wait; otherwise the node is down and waiting helps nothing.
    const refusal =
      response.status === 429 || (response.status === 503 && response.headers.has("retry-after"));
    if (!refusal) {
      state.refusals = 0;
      return false;
    }
    const now = this.now();
    state.refusals += 1;
    const doubling = Math.min(FIRST_BACKOFF_MS * 2 ** (state.refusals - 1), MAX_BACKOFF_MS);
    const asked = askedWait(response, now);
    const wait =
      asked ?? Math.min(doubling + Math.round(doubling * 0.2 * this.jitter()), MAX_BACKOFF_MS);
    state.limitedUntil = Math.max(state.limitedUntil, now + wait);
    return true;
  }

  /** A refusal seen as an error rather than an answer (ccxt throws on 429): the host backs off. */
  refused(host: string): void {
    this.record(host, new Response(null, { status: 429 }));
  }

  /** Sends through the gate; a refused request is sent once more after the back-off. */
  async send(target: string, request: () => Promise<Response> | Response): Promise<Response> {
    const host = new URL(target).host;
    await this.acquire(host);
    const first = await request();
    if (!this.record(host, first)) return first;
    await this.acquire(host);
    const second = await request();
    this.record(host, second);
    return second;
  }

  /** What each host used in the last minute; hosts with nothing to tell are left out. */
  usage(): HostUsage[] {
    const now = this.now();
    const rows: HostUsage[] = [];
    for (const [host, state] of this.hosts) {
      const used = state.sent.filter((at) => at > now - MINUTE_MS && at <= now).length;
      const limitedUntil = state.limitedUntil > now ? state.limitedUntil : null;
      if (used === 0 && limitedUntil === null) continue;
      const { perMinute } = this.budget(host);
      rows.push({ host, used, limit: Number.isFinite(perMinute) ? perMinute : null, limitedUntil });
    }
    return rows.sort((a, b) => a.host.localeCompare(b.host));
  }
}

/** The gate of this process. */
export const GATE = new HostGate();

const urlOf = (input: string | URL | Request) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/** `fetch` through the gate of this process (viem's `fetchFn`, prices). */
export const gatedFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> =>
  GATE.send(urlOf(input), () => fetch(input, init));

/** `net.usage`: what each host used in the last minute, for the data sources tab (S02). */
export function gateHandlers(gate: HostGate = GATE) {
  return { "net.usage": async () => ({ hosts: gate.usage() }) };
}
