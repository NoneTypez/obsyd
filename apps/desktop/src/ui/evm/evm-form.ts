import type { NewEvmNetwork } from "../../core/evm-service";

/** The four fields of «Add EVM network» as typed. */
export interface EvmFields {
  name: string;
  chainId: string;
  rpc: string;
  symbol: string;
}

/** Where the dialog stands: typing, waiting for the core, refused (the error of the core) or added. */
export type EvmPhase =
  | { kind: "form" }
  | { kind: "checking" }
  | { kind: "refused"; error: unknown }
  | { kind: "added" };

/** A reference state opens the dialog with its fields and its result. */
export interface EvmStart {
  fields: EvmFields;
  phase?: EvmPhase;
}

export const EMPTY_FIELDS: EvmFields = { name: "", chainId: "", rpc: "", symbol: "" };

// The limits of the core (`commands/evm_chains/flow.rs`, `checked`): the button stays off outside them.
const MAX_NAME_CHARS = 64;
const MAX_SYMBOL_CHARS = 12;
const MAX_URL_BYTES = 2048;
const RPC_URL = /^https?:\/\/[^\s/][^\s]*$/;

const chars = (text: string) => [...text].length;

function chainIdOf(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const id = Number(text);
  return id >= 1 && id <= Number.MAX_SAFE_INTEGER ? id : null;
}

/** The network the core takes, trimmed, or `null` while a field is empty or out of the core's rules. */
export function networkOf(fields: EvmFields): NewEvmNetwork | null {
  const label = fields.name.trim();
  const symbol = fields.symbol.trim();
  const rpcUrl = fields.rpc.trim();
  const chainId = chainIdOf(fields.chainId.trim());
  if (label === "" || chars(label) > MAX_NAME_CHARS) return null;
  if (symbol === "" || chars(symbol) > MAX_SYMBOL_CHARS) return null;
  if (!RPC_URL.test(rpcUrl) || new TextEncoder().encode(rpcUrl).length > MAX_URL_BYTES) return null;
  if (chainId === null) return null;
  return { label, chainId, rpcUrl, symbol };
}

/**
 * `wl.evm.error` is the reference's example, not a template: «chain ID 1, not 42161». Until a design freeze gives
 * it `{reported}` and `{entered}` (Q60) the window puts the real numbers in their place, as W05 does (Q59).
 */
const DEMO_REPORTED = "1";
const DEMO_ENTERED = "42161";
const EXAMPLES = new RegExp(`\\b(${DEMO_ENTERED}|${DEMO_REPORTED})\\b`, "g");

const reportedOf = (error: unknown): number | null =>
  typeof error === "object" && error !== null && "ChainIdMismatch" in error
    ? (error as { ChainIdMismatch: { reported: number } }).ChainIdMismatch.reported
    : null;

/**
 * The sentence of a refusal: another chain names both chain ids, a silent node or sidecar says the node did not
 * answer, anything else (a network already added, a locked vault, storage) the general sentence until Q60.
 */
export function refusalText(t: (key: string) => string, error: unknown, entered: number): string {
  const reported = reportedOf(error);
  if (reported !== null) {
    const numbers: Record<string, string> = {
      [DEMO_REPORTED]: String(reported),
      [DEMO_ENTERED]: String(entered),
    };
    return t("wl.evm.error").replace(EXAMPLES, (example) => numbers[example] ?? example);
  }
  if (error === "NetworkUnavailable" || error === "SidecarUnavailable") return t("rn.err.rpc");
  return t("wl.error.text");
}
