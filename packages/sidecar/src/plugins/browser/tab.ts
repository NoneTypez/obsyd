// One page of a target's browser (PL03, ADR 0093). Its operations run one after another, in the order the plugin
// asked; each acts only while the page is on an https host of the manifest (a page a redirect or a link took
// elsewhere is `hostNotAllowed`), finds its element by CSS in the main frame, and ends with a refusal code — never
// with Playwright's message, which could carry what the page holds. A failed connection is `proxy` when the profile's
// proxy failed it, `network` otherwise. The password of an account goes only into a password field, and the page is
// checked again once it is typed.
import type { Locator, Page } from "playwright-core";
import { hostAllowed } from "../host/http-request.ts";
import { Refused, refuse } from "../host/refusal.ts";
import { MAX_TEXT, MAX_WAIT_MS } from "./args.ts";
import type { Gate } from "./gate.ts";

/** Below this share of the seconds asked, a video did not really play. */
const PLAYED_SHARE = 0.5;

/** The part of a page's video or audio element `play` uses (the sidecar has no DOM types). */
interface Media {
  readonly tagName: string;
  muted: boolean;
  readonly currentTime: number;
  readonly ended: boolean;
  play(): Promise<void>;
  pause(): void;
}

export interface TabScope {
  readonly hosts: readonly string[];
  readonly gate: Gate;
  /** Aborted when the target stops: every operation is `stopped` then. */
  readonly signal: AbortSignal;
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms);
    function done() {
      signal.removeEventListener("abort", stop);
      resolve();
    }
    function stop() {
      clearTimeout(timer);
      reject(new Refused("stopped"));
    }
    signal.addEventListener("abort", stop, { once: true });
  });
}

export class BrowserTab {
  readonly #page: Page;
  readonly #scope: TabScope;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(page: Page, scope: TabScope) {
    this.#page = page;
    this.#scope = scope;
  }

  /** Runs one operation after the ones asked before it. */
  #run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(
      () => this.#guard(work),
      () => this.#guard(work),
    );
    this.#queue = next.catch(() => undefined);
    return next;
  }

  async #guard<T>(work: () => Promise<T>): Promise<T> {
    if (this.#scope.signal.aborted) refuse("stopped");
    const failures = this.#scope.gate.proxyFailures;
    try {
      return await work();
    } catch (error) {
      if (this.#scope.signal.aborted) throw new Refused("stopped");
      if (error instanceof Refused) throw error;
      throw new Refused(this.#scope.gate.proxyFailures > failures ? "proxy" : "network");
    }
  }

  /** The page's host, when it is an https host of the manifest. */
  #host(): string {
    let url: URL;
    try {
      url = new URL(this.#page.url());
    } catch {
      return refuse("hostNotAllowed");
    }
    if (url.protocol !== "https:" || !hostAllowed(url.hostname, this.#scope.hosts))
      refuse("hostNotAllowed");
    return url.hostname;
  }

  #find(selector: string): Locator {
    this.#host();
    return this.#page.mainFrame().locator(`css=${selector}`).first();
  }

  goto(url: URL): Promise<void> {
    return this.#run(async () => {
      await this.#page.goto(url.href, { timeout: MAX_WAIT_MS, waitUntil: "load" });
      this.#host();
    });
  }

  click(selector: string): Promise<void> {
    return this.#run(() => this.#find(selector).click());
  }

  fill(selector: string, text: string): Promise<void> {
    return this.#run(() => this.#find(selector).fill(text));
  }

  text(selector: string): Promise<string> {
    // biome-ignore lint/performance/useDomNodeTextContent: the SDK gives the visible text; textContent also holds hidden text and scripts
    return this.#run(async () => (await this.#find(selector).innerText()).slice(0, MAX_TEXT));
  }

  waitFor(selector: string, timeoutMs: number): Promise<void> {
    return this.#run(() => this.#find(selector).waitFor({ state: "attached", timeout: timeoutMs }));
  }

  /** Plays a video or audio element muted for `seconds`, then pauses it; one that does not move is `network`. */
  play(selector: string, seconds: number): Promise<void> {
    return this.#run(async () => {
      const element = this.#find(selector);
      const start = await element.evaluate(async (node) => {
        const media = node as unknown as Media;
        if (media.tagName !== "VIDEO" && media.tagName !== "AUDIO") return null;
        media.muted = true;
        try {
          await media.play();
        } catch {
          return -1;
        }
        return media.currentTime;
      });
      if (start === null) refuse("invalid");
      if (start === -1) refuse("network");
      await pause(seconds * 1000, this.#scope.signal);
      const end = await element.evaluate((node) => {
        const media = node as unknown as Media;
        media.pause();
        return { time: media.currentTime, ended: media.ended };
      });
      const played = end.time - (start as number) >= seconds * PLAYED_SHARE;
      if (!played && !end.ended) refuse("network");
    });
  }

  /**
   * Types a password the core gives for this page's host into a password field: `secret` is asked only once the
   * field is one, and the page must still be on the same host after typing.
   */
  fillPassword(selector: string, secret: (host: string) => Promise<string>): Promise<void> {
    return this.#run(async () => {
      const host = this.#host();
      const field = this.#find(selector);
      const isPassword = await field.evaluate((node) => {
        const input = node as unknown as { tagName: string; type?: string };
        return input.tagName === "INPUT" && input.type === "password";
      });
      if (!isPassword) refuse("invalid");
      await field.fill(await secret(host));
      if (this.#host() !== host) refuse("hostNotAllowed");
    });
  }

  async close(): Promise<void> {
    await this.#page.close().catch(() => undefined);
  }
}
