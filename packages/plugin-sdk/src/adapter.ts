// An own exchange adapter (E09, ADR 0091): a plugin of `kind: "adapter"` that connects an exchange OBSYD does not
// list. It never sees the API key or secret. Its manifest describes how the exchange signs a request; the core
// builds and signs every request by that description, and only the reads the manifest lists, on its one host.

/** The HMAC the exchange signs with. */
export type SigningAlgorithm = "hmac-sha256" | "hmac-sha512";

/** How the signature is written: lower-case hexadecimal or standard base64. */
export type SignatureEncoding = "hex" | "base64";

/** Where a value goes: a header (`header:X-Api-Key`) or a query parameter (`query:signature`). */
export type Placement = `header:${string}` | `query:${string}`;

/**
 * A part of the text the core signs, joined by `separator` in the order given:
 * - `timestamp`: the time of the request, in the unit of `timestamp.unit`;
 * - `method`: `GET`;
 * - `path`: the path of the request, without the query;
 * - `query`: the query as sent (the adapter's parameters in its order, then the time and the key when they go
 *   into the query), without the signature;
 * - `apiKey`: the API key of the account.
 */
export type PrehashPart = "timestamp" | "method" | "path" | "query" | "apiKey";

export interface AdapterSigning {
  readonly algorithm: SigningAlgorithm;
  readonly encoding: SignatureEncoding;
  readonly timestamp: { readonly unit: "ms" | "s"; readonly in: Placement };
  readonly apiKey: Placement;
  readonly signature: Placement;
  /** 1 to 5 parts, each at most once. */
  readonly prehash: readonly PrehashPart[];
  /** At most 8 characters; none when absent. */
  readonly separator?: string;
}

/** A read the adapter may ask: v1 has GET only, by its exact path. */
export interface AdapterRead {
  readonly method: "GET";
  /** Starts with `/`; `a-z A-Z 0-9 - _ . / ~` only. */
  readonly path: string;
}

/** The `exchange` block of an adapter's manifest; the person sees it at install. */
export interface ExchangeSpec {
  /** The exchange's name on the screens: 1 to 32 characters. */
  readonly name: string;
  /** 1 to 16 reads. */
  readonly reads: readonly AdapterRead[];
  readonly signing: AdapterSigning;
}

/** What OBSYD asks the adapter to do. `balances` is called from E09b on. */
export type AdapterOperation = "checkKey" | "balances";

/** One signed read: the core adds the time, the key and the signature. */
export interface AdapterRequest {
  readonly method: "GET";
  readonly path: string;
  /** The adapter's own parameters, in their order: names and values of printable text. */
  readonly query?: readonly (readonly [string, string])[];
}

/** The exchange's answer: its status and body as text (at most 512 KiB). */
export interface AdapterReply {
  readonly status: number;
  readonly body: string;
}

/** What the key may do: the shape of the built-in exchanges (`null` when the exchange does not tell). */
export interface KeyRights {
  readonly read: boolean;
  readonly spot: boolean | null;
  readonly withdraw: boolean | null;
}

/** One asset of the account; amounts are exact decimal text. */
export interface AdapterBalance {
  readonly asset: string;
  readonly free: string;
  readonly locked: string;
}

export interface AdapterExchangeApi {
  /** A read of the manifest's list, signed by the core and sent to the manifest's host. */
  request(request: AdapterRequest): Promise<AdapterReply>;
}

export interface AdapterContext {
  readonly operation: AdapterOperation;
  /** Aborted when OBSYD stops waiting; pending calls fail then. */
  readonly signal: AbortSignal;
  readonly exchange: AdapterExchangeApi;
}

/** What each operation answers. */
export interface AdapterResults {
  readonly checkKey: KeyRights;
  readonly balances: readonly AdapterBalance[];
}

/**
 * An adapter's entry has one default export of this type. It runs once per operation, in a process of its own.
 *
 * @example
 * import type { AdapterContext, KeyRights } from "@obsyd/plugin-sdk";
 * export default async function run(ctx: AdapterContext): Promise<KeyRights> {
 *   const reply = await ctx.exchange.request({ method: "GET", path: "/api/v1/key" });
 *   return { read: reply.status === 200, spot: null, withdraw: null };
 * }
 */
export type AdapterRun = (ctx: AdapterContext) => Promise<AdapterResults[AdapterOperation]>;
