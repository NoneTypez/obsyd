// The profile's own browser (PL01, ADR 0080; PL03, ADR 0093; ADR 0015). Playwright runs in the sidecar, not in the
// plugin: each method is one call the host judges and carries out. A page goes only to https hosts of the manifest's
// `hosts`, and acts only while it stays on one (`hostNotAllowed` otherwise). In the trial before a run (`mode: "dry"`)
// no browser starts: each call is judged and answers as if done — `text` is empty, `waitFor` and `play` end at once,
// nothing is typed.
import type { AccountService } from "./accounts.ts";

/**
 * A CSS selector of the page's main frame (at most 512 characters); the first element it finds is used. Playwright's
 * other engines (`text=`, `xpath=`, `>>` chains) are refused with `invalid`.
 */
export type Selector = string;

export interface BrowserPage {
  /** Opens an https URL of a host of `hosts` in this tab (at most 60 s); the browser goes through the profile's proxy. */
  goto(url: string): Promise<void>;
  click(selector: Selector): Promise<void>;
  /** Types text the plugin knows itself (at most 4 KiB). */
  fill(selector: Selector, text: string): Promise<void>;
  /**
   * The host types the login or the password of the target's account of that service; `login` chooses among several
   * accounts of the service. The plugin never sees the password: it goes only into a password field
   * (`<input type="password">`, else `invalid`) of a page whose host the core names for the service (`twitter` →
   * `x.com`, `twitter.com`; `telegram` → `web.telegram.org`; any other host or service is `hostNotAllowed`).
   */
  fillAccount(
    selector: Selector,
    account: AccountService,
    field: "login" | "password",
    login?: string,
  ): Promise<void>;
  /** The visible text of the first element (at most 4 KiB); the value of a field is not its text. */
  text(selector: Selector): Promise<string>;
  /** Waits until the element is on the page; at most `timeoutMs` (30 000 when absent, 60 000 at most). */
  waitFor(selector: Selector, timeoutMs?: number): Promise<void>;
  /**
   * Plays the video or audio element muted for that many seconds (1 to 600, within the run's time), then pauses it;
   * an element that is not one is `invalid`, one that does not play is `network`.
   */
  play(selector: Selector, seconds: number): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserApi {
  /**
   * A new tab of the target profile's persistent browser (its cookies and sessions stay); at most four per target.
   * A wallet of the pool has no profile and no browser: `missing`, as without Chrome (or Edge on Windows).
   */
  open(): Promise<BrowserPage>;
}
