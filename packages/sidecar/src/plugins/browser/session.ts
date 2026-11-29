// The browser of one target of a run (PL03, ADR 0093): `ctx.browser` calls of one plugin process. The target
// profile's browser is taken from the pool on the first `open` and given back when the target ends; a wallet of the
// pool has no profile and so no browser (`missing`). A target has at most four pages. The login of an account is
// typed from the target's accounts (the plugin sees it anyway); its password is asked from the core for the page's
// host, which the core alone judges, and goes only into the page. When the target is aborted, its pages close and
// every call is `stopped`.
import type { TargetAccount } from "@obsyd/plugin-sdk";
import type { ProxySpec } from "../../proxy/tunnel.ts";
import { refuse } from "../host/refusal.ts";
import {
  type AccountFill,
  accountFillOf,
  argsOf,
  pageOf,
  secondsOf,
  selectorOf,
  textOf,
  urlOf,
  waitOf,
} from "./args.ts";
import type { BrowserPool, Lease } from "./pool.ts";
import { BrowserTab } from "./tab.ts";

export const MAX_PAGES = 4;

/** What the host asks the core for one password: the account and the host of the page it goes into. */
export interface PasswordAsk {
  readonly service: string;
  readonly login: string | null;
  readonly host: string;
}

export interface SessionScope {
  readonly pool: BrowserPool;
  /** The target profile's browser folder; none for a wallet of the pool. */
  readonly dir: string | null;
  readonly proxy: ProxySpec | null;
  /** The manifest's `hosts`. */
  readonly hosts: readonly string[];
  readonly accounts: readonly TargetAccount[];
  readonly deadlineMs: number;
  /** The password of the target's account for a page's host, from the core. */
  readonly password: (ask: PasswordAsk) => Promise<string>;
}

/** The account of the target a fill names: by its service, and its login when there are several. */
export function accountOf(accounts: readonly TargetAccount[], fill: AccountFill): TargetAccount {
  const ofService = accounts.filter((account) => account.service === fill.service);
  const found =
    fill.login === null
      ? ofService.length > 1
        ? refuse("invalid")
        : ofService[0]
      : ofService.find((account) => account.login === fill.login);
  return found ?? refuse("missing");
}

export class BrowserSession {
  readonly #scope: SessionScope;
  readonly #tabs = new Map<number, BrowserTab>();
  readonly #abort = new AbortController();
  #lease: Promise<Lease> | null = null;
  #next = 1;
  #opened = 0;

  constructor(scope: SessionScope) {
    this.#scope = scope;
  }

  /** Serves one `browser.<method>` call; `signal` is the target's. */
  async call(method: string, params: unknown, signal: AbortSignal): Promise<unknown> {
    this.#watch(signal);
    if (this.#abort.signal.aborted) refuse("stopped");
    if (method === "open") return this.#open(params);
    if (method === "fillAccount") return this.#fillAccount(params);
    const fields = argsOf(params, ["page", "url", "selector", "text", "timeoutMs", "seconds"]);
    const tab = this.#tabs.get(pageOf(fields.page)) ?? refuse("invalid");
    switch (method) {
      case "goto":
        return tab.goto(urlOf(fields.url, this.#scope.hosts));
      case "click":
        return tab.click(selectorOf(fields.selector));
      case "fill":
        return tab.fill(selectorOf(fields.selector), textOf(fields.text));
      case "text":
        return tab.text(selectorOf(fields.selector));
      case "waitFor":
        return tab.waitFor(selectorOf(fields.selector), waitOf(fields.timeoutMs));
      case "play":
        return tab.play(
          selectorOf(fields.selector),
          secondsOf(fields.seconds, this.#scope.deadlineMs),
        );
      case "close":
        return this.#close(pageOf(fields.page), tab);
      default:
        return refuse("invalid");
    }
  }

  /** Closes the target's pages and gives its browser back. */
  async dispose(): Promise<void> {
    this.#abort.abort();
    await Promise.all([...this.#tabs.values()].map((tab) => tab.close()));
    this.#tabs.clear();
    const lease = await this.#lease?.catch(() => null);
    await lease?.release();
  }

  #watch(signal: AbortSignal): void {
    if (signal.aborted) void this.dispose();
    else signal.addEventListener("abort", () => void this.dispose(), { once: true });
  }

  async #open(params: unknown): Promise<{ page: number }> {
    argsOf(params, []);
    if (this.#scope.dir === null) refuse("missing");
    if (this.#opened >= MAX_PAGES) refuse("invalid");
    this.#opened += 1;
    this.#lease ??= this.#scope.pool.acquire(this.#scope.dir as string, this.#scope.proxy);
    const lease = await this.#lease;
    const page = await lease.context.newPage();
    if (this.#abort.signal.aborted) {
      await page.close().catch(() => undefined);
      refuse("stopped");
    }
    const id = this.#next++;
    const scope = { hosts: this.#scope.hosts, gate: lease.gate, signal: this.#abort.signal };
    this.#tabs.set(id, new BrowserTab(page, scope));
    return { page: id };
  }

  async #fillAccount(params: unknown): Promise<void> {
    const fill = accountFillOf(params);
    const tab = this.#tabs.get(fill.page) ?? refuse("invalid");
    const account = accountOf(this.#scope.accounts, fill);
    if (fill.field === "login") return tab.fill(fill.selector, account.login);
    const ask = { service: fill.service, login: fill.login };
    return tab.fillPassword(fill.selector, (host) => this.#scope.password({ ...ask, host }));
  }

  async #close(id: number, tab: BrowserTab): Promise<null> {
    this.#tabs.delete(id);
    await tab.close();
    return null;
  }
}
