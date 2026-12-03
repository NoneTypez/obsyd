import ccxt from "ccxt";
import { GATE } from "../net/gate.ts";
import type { ExchangeId } from "./create.ts";

// Signing of exchange requests is delegated to the core (ADR 0028, Q02 option A). ccxt gets placeholders
// instead of keys; its `hmac` returns a placeholder signature; the finished request goes to the core, which
// builds the signature itself and returns the request with the real values. The sidecar never holds the
// HMAC key. The placeholders are part of protocol v1: the core looks for exactly these strings.
export const PLACEHOLDER_API_KEY = "OBSYD_API_KEY";
export const PLACEHOLDER_PASSPHRASE = "OBSYD_PASSPHRASE";
export const PLACEHOLDER_SIGNATURE = "OBSYD_SIGNATURE";
const UNUSED = "OBSYD_UNUSED";
const PLACEHOLDERS = [PLACEHOLDER_API_KEY, PLACEHOLDER_PASSPHRASE, PLACEHOLDER_SIGNATURE, UNUSED];

/** A request as it goes over the wire. */
export interface WireRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

export interface SignCall {
  account: string;
  exchange: ExchangeId;
  request: WireRequest;
  /** The run an order belongs to (E07): the core signs an order only inside it. */
  run?: string;
}

/** The core's answer: the same request with every placeholder filled (Binance signs POST in the body). */
export interface SignedRequest {
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

export type CoreSign = (call: SignCall) => Promise<SignedRequest>;
export type SendRequest = (
  url: string,
  method: string,
  headers: Record<string, string> | undefined,
  body: string | undefined,
) => Promise<unknown>;

interface Delegable {
  apiKey: string;
  secret: string;
  password: string;
  hmac: (...args: unknown[]) => string;
  fetch: SendRequest;
}

export interface Delegation {
  exchange: ExchangeId;
  account: string;
  sign: CoreSign;
  /** The run of the orders this exchange places (E07); reads name none. */
  run?: string;
  /** Where the signed request goes; by default the exchange's own `fetch`. */
  send?: SendRequest;
}

export class PlaceholderLeftError extends Error {
  constructor() {
    super("a placeholder is left in the signed request");
  }
}

function hasPlaceholder(signed: SignedRequest): boolean {
  const texts = [signed.url, signed.body ?? "", ...Object.values(signed.headers)];
  return texts.some((text) => PLACEHOLDERS.some((placeholder) => text.includes(placeholder)));
}

/** Makes every signed request of `target` go through the core. */
export function delegateSigning(target: object, delegation: Delegation): void {
  const exchange = target as Delegable;
  const send = delegation.send ?? exchange.fetch.bind(exchange);
  exchange.apiKey = PLACEHOLDER_API_KEY;
  exchange.secret = UNUSED;
  exchange.password = PLACEHOLDER_PASSPHRASE;
  exchange.hmac = () => PLACEHOLDER_SIGNATURE;
  exchange.fetch = async (url, method = "GET", headers, body) => {
    const request: WireRequest = {
      method,
      url,
      headers: { ...(headers ?? {}) },
      body: body ?? null,
    };
    const signed = await delegation.sign({
      account: delegation.account,
      exchange: delegation.exchange,
      request,
      ...(delegation.run === undefined ? {} : { run: delegation.run }),
    });
    if (hasPlaceholder(signed)) throw new PlaceholderLeftError();
    // The exchange's budget is counted by the gate of the process (S02); ccxt throws a refusal, not an answer.
    const host = new URL(signed.url).host;
    await GATE.acquire(host);
    try {
      return await send(signed.url, method, signed.headers, signed.body ?? undefined);
    } catch (error) {
      if (error instanceof ccxt.DDoSProtection) GATE.refused(host);
      throw error;
    }
  };
}
