// The manifest of a plugin package (PL01, ADR 0080): `manifest.json` at the root of the plugin folder.
// OBSYD reads it at install; a missing or unknown field refuses the package and installs nothing.
import type { ExchangeSpec } from "./adapter.ts";

/** `task` does the work of a project for each target; `adapter` connects an own exchange (E09). */
export type PluginKind = "task" | "adapter";

/**
 * What the code asks OBSYD for; the install dialog shows each one and the person confirms them.
 * - `network`: `ctx.http` to the manifest's `hosts` through the profile's proxy, and `ctx.chain` reads.
 * - `browser`: `ctx.browser`, the profile's own browser, its pages on the manifest's `hosts` (PL03).
 * - `signing`: `ctx.sign`, within the run's allow list and limits.
 * - `exchange`: `ctx.exchange` reads of the target's exchange accounts.
 */
export type PluginRequest = "network" | "browser" | "signing" | "exchange";

/** The level of the `ctx` API the plugin is written for. A new level is a new SDK major version. */
export type SdkLevel = 1;

/** An EVM network as the core names it: `evm:<chain id>`. */
export type EvmNetworkKey = `evm:${number}`;

/** A `0x`-prefixed hexadecimal text: an address, a hash, call data. */
export type Hex = `0x${string}`;

export interface PluginManifest {
  /**
   * 1 to 64 of `a-z`, `0-9` and `-`, starting with a letter or a digit. Installing a package with the id of
   * an installed plugin updates it: running runs finish on the old version, new runs take the new one.
   */
  readonly id: string;
  /** The name shown on the screens; the id when absent. */
  readonly name?: string;
  /** Semantic Versioning 2.0.0 (`1.4.0`, `2.0.0-rc.1`). */
  readonly version: string;
  /** One sentence, at most 200 characters. */
  readonly description: string;
  /** The file the plugin starts from, relative to the folder: `.ts`, `.mts`, `.js` or `.mjs`, inside it. */
  readonly entry: string;
  readonly kind: PluginKind;
  readonly sdk: SdkLevel;
  /** Each request at most once; an empty list asks for nothing but `ctx.log` and `ctx.account`. */
  readonly requests: readonly PluginRequest[];
  /**
   * Required with `network` or `browser`, forbidden without both: the only hosts `ctx.http` reaches and a browser
   * page may go to, over https.
   * `api.example.org` is that host; `*.example.org` its subdomains (not the host itself). A bare `*` is refused.
   */
  readonly hosts?: readonly string[];
  /**
   * The contracts the plugin calls, by network. The run permission (RN03) offers them as the allow list;
   * the person sees and confirms them. Nothing outside the permitted list is signed.
   */
  readonly contracts?: Readonly<Record<EvmNetworkKey, readonly Hex[]>>;
  /** The steps `ctx.log.step` names: 1 to 32 of `a-z`, `0-9` and `_`, starting with a letter. */
  readonly steps?: readonly string[];
  /**
   * Required with `kind: "adapter"`, forbidden with `task` (E09): the exchange, its reads and how it signs. An
   * adapter requests `network` and `exchange` and names exactly one host, the exchange's API.
   */
  readonly exchange?: ExchangeSpec;
}
