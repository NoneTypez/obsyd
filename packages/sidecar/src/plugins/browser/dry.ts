// `ctx.browser` in the trial before a run (PL03, ADR 0093; RN03b): the trial counts money, which a browser does not
// spend, and must not touch the profile's sessions or a site, so no browser starts. Every call is judged as in a run —
// a page exists and stands on a host of the manifest, the URL, the selector, the text, the account — and then answers
// as if it were done: `text` is empty, `waitFor` and `play` end at once, nothing is typed and the core is never asked
// for a password.
import type { TargetAccount } from "@obsyd/plugin-sdk";
import { refuse } from "../host/refusal.ts";
import {
  accountFillOf,
  argsOf,
  pageOf,
  secondsOf,
  selectorOf,
  textOf,
  urlOf,
  waitOf,
} from "./args.ts";
import { accountOf, MAX_PAGES } from "./session.ts";

export interface DryScope {
  readonly dir: string | null;
  readonly hosts: readonly string[];
  readonly accounts: readonly TargetAccount[];
  readonly deadlineMs: number;
}

export class DryBrowser {
  readonly #scope: DryScope;
  /** Each page and whether it was sent to a host of the manifest. */
  readonly #pages = new Map<number, boolean>();
  #next = 1;

  constructor(scope: DryScope) {
    this.#scope = scope;
  }

  async call(method: string, params: unknown, _signal: AbortSignal): Promise<unknown> {
    if (method === "open") return this.#open(params);
    if (method === "fillAccount") {
      const fill = accountFillOf(params);
      if (!this.#pages.has(fill.page)) refuse("invalid");
      accountOf(this.#scope.accounts, fill);
      this.#on(fill.page);
      return null;
    }
    const fields = argsOf(params, ["page", "url", "selector", "text", "timeoutMs", "seconds"]);
    const page = pageOf(fields.page);
    if (!this.#pages.has(page)) refuse("invalid");
    if (method === "goto") {
      urlOf(fields.url, this.#scope.hosts);
      this.#pages.set(page, true);
      return null;
    }
    if (method === "close") {
      this.#pages.delete(page);
      return null;
    }
    // The arguments first, then the page's host: the order of a run (`session.ts`, `tab.ts`).
    selectorOf(fields.selector);
    if (method === "fill") textOf(fields.text);
    else if (method === "waitFor") waitOf(fields.timeoutMs);
    else if (method === "play") secondsOf(fields.seconds, this.#scope.deadlineMs);
    else if (method !== "click" && method !== "text") refuse("invalid");
    this.#on(page);
    return method === "text" ? "" : null;
  }

  async dispose(): Promise<void> {
    this.#pages.clear();
  }

  #open(params: unknown): { page: number } {
    argsOf(params, []);
    if (this.#scope.dir === null) refuse("missing");
    if (this.#next > MAX_PAGES) refuse("invalid");
    const page = this.#next++;
    this.#pages.set(page, false);
    return { page };
  }

  /** A page that exists and was sent to a host of the manifest. */
  #on(page: number): void {
    const known = this.#pages.get(page);
    if (known === undefined) refuse("invalid");
    if (known === false) refuse("hostNotAllowed");
  }
}
