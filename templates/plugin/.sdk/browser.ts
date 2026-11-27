// The profile's own browser (PL01, ADR 0080; ADR 0015). Playwright runs in the sidecar, not in the plugin;
// the page methods are the first set, which PL03 may extend.
import type { AccountService } from "./accounts.ts";

/** A CSS selector of the page. */
export type Selector = string;

export interface BrowserPage {
  /** Opens a URL in this tab; the browser goes through the profile's proxy. */
  goto(url: string): Promise<void>;
  click(selector: Selector): Promise<void>;
  /** Types text the plugin knows itself. */
  fill(selector: Selector, text: string): Promise<void>;
  /**
   * The host types the login or the password of the target's account of that service; the plugin never
   * sees the value.
   */
  fillAccount(
    selector: Selector,
    account: AccountService,
    field: "login" | "password",
  ): Promise<void>;
  /** The visible text of the first element. */
  text(selector: Selector): Promise<string>;
  /** Waits until the element is on the page; at most `timeoutMs` (30 000 when absent). */
  waitFor(selector: Selector, timeoutMs?: number): Promise<void>;
  /** Plays the video element for that many seconds. */
  play(selector: Selector, seconds: number): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserApi {
  /** A new tab of the target profile's persistent browser (its cookies and sessions stay). */
  open(): Promise<BrowserPage>;
}
