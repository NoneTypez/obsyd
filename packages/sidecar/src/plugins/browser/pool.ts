// The browsers of profiles (PL03, ADR 0093): one persistent context of the system browser per profile folder the core
// names (`<app data>/browser/<profile id>`), shared by the targets of that profile that run at the same time and
// closed when the last one ends. The browser is the system's Google Chrome, or Microsoft Edge on Windows when Chrome
// is absent (Q107: no browser of our own yet); without either the call is `missing`. It runs without a window, behind
// the profile's gate (`gate.ts`), with its password manager and autofill switched off before it starts, so a password
// the host types is never kept in the profile folder. Playwright is loaded only when a browser is first needed.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BrowserContext } from "playwright-core";
import type { ProxySpec } from "../../proxy/tunnel.ts";
import { Refused } from "../host/refusal.ts";
import { type Gate, openGate } from "./gate.ts";

export const DEFAULT_TIMEOUT_MS = 30_000;

export interface PoolOptions {
  /** Test seam: public keys (SPKI SHA-256, base64) of certificates the browser trusts besides the system ones. */
  readonly trust?: readonly string[] | undefined;
  /** Test seam: a certificate an https proxy may present (the gate's TLS to it). */
  readonly ca?: string | undefined;
  /** Browser channels to try in order; by default Chrome, and Edge on Windows. */
  readonly channels?: readonly string[] | undefined;
}

export interface Lease {
  readonly context: BrowserContext;
  readonly gate: Gate;
  release(): Promise<void>;
}

interface Entry {
  readonly ready: Promise<{ context: BrowserContext; gate: Gate }>;
  users: number;
}

const OFF = { credentials_enable_service: false, profile: { password_manager_enabled: false } };

/** Switches the password manager and autofill off in the profile's preferences before the browser reads them. */
export async function quietPreferences(dir: string): Promise<void> {
  const folder = join(dir, "Default");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, "Preferences");
  let prefs: Record<string, unknown> = {};
  try {
    const read = JSON.parse(await readFile(file, "utf8")) as unknown;
    if (typeof read === "object" && read !== null && !Array.isArray(read))
      prefs = read as Record<string, unknown>;
  } catch {
    prefs = {};
  }
  const profile = (prefs.profile ?? {}) as Record<string, unknown>;
  const autofill = (prefs.autofill ?? {}) as Record<string, unknown>;
  const next = {
    ...prefs,
    ...OFF,
    profile: { ...profile, ...OFF.profile },
    autofill: { ...autofill, enabled: false, profile_enabled: false, credit_card_enabled: false },
  };
  await writeFile(file, JSON.stringify(next), { mode: 0o600 });
}

function argsOf(trust: readonly string[]): string[] {
  const args = [
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  ];
  if (trust.length > 0) args.push(`--ignore-certificate-errors-spki-list=${trust.join(",")}`);
  return args;
}

const defaultChannels = () => (process.platform === "win32" ? ["chrome", "msedge"] : ["chrome"]);

export class BrowserPool {
  readonly #options: PoolOptions;
  readonly #entries = new Map<string, Entry>();

  constructor(options: PoolOptions = {}) {
    this.#options = options;
  }

  /** How many profile browsers are open. */
  get open(): number {
    return this.#entries.size;
  }

  /** The browser of a profile folder, started on first use; `release` when the target ends. */
  async acquire(dir: string, proxy: ProxySpec | null): Promise<Lease> {
    let entry = this.#entries.get(dir);
    if (entry === undefined) {
      entry = { ready: this.#launch(dir, proxy), users: 0 };
      this.#entries.set(dir, entry);
      entry.ready.catch(() => this.#entries.delete(dir));
    }
    entry.users += 1;
    const held = entry;
    let opened: { context: BrowserContext; gate: Gate };
    try {
      opened = await held.ready;
    } catch (error) {
      held.users -= 1;
      throw error;
    }
    let released = false;
    const release = async () => {
      if (released) return;
      released = true;
      held.users -= 1;
      if (held.users === 0 && this.#entries.get(dir) === held) await this.#close(dir, held);
    };
    return { ...opened, release };
  }

  /** Closes every browser (the sidecar stops, or a test ends). */
  async closeAll(): Promise<void> {
    await Promise.all([...this.#entries].map(([dir, entry]) => this.#close(dir, entry)));
  }

  async #close(dir: string, entry: Entry): Promise<void> {
    this.#entries.delete(dir);
    const opened = await entry.ready.catch(() => null);
    if (opened === null) return;
    await opened.context.close().catch(() => undefined);
    await opened.gate.close();
  }

  async #launch(dir: string, proxy: ProxySpec | null) {
    await quietPreferences(dir);
    const gate = await openGate(proxy, { ca: this.#options.ca });
    try {
      const context = await this.#start(dir, gate);
      context.setDefaultTimeout(DEFAULT_TIMEOUT_MS);
      context.once("close", () => {
        if (this.#entries.get(dir)?.users === 0) this.#entries.delete(dir);
      });
      return { context, gate };
    } catch (error) {
      await gate.close();
      throw error;
    }
  }

  async #start(dir: string, gate: Gate): Promise<BrowserContext> {
    const { chromium } = await import("playwright-core");
    for (const channel of this.#options.channels ?? defaultChannels()) {
      try {
        return await chromium.launchPersistentContext(dir, {
          channel,
          headless: true,
          proxy: { server: `http://127.0.0.1:${gate.port}` },
          acceptDownloads: false,
          args: argsOf(this.#options.trust ?? []),
        });
      } catch {
        // This browser is not installed (or would not start): the next one is tried.
      }
    }
    throw new Refused("missing");
  }
}
