/** The fields of «Add token by contract» (W11, ADR 0103): an EVM network the core reads and the contract. */
export interface AddTokenFields {
  network: string;
  contract: string;
}

export type AddTokenPhase =
  | { kind: "form" }
  | { kind: "adding" }
  | { kind: "refused"; error: unknown }
  | { kind: "added"; name: string };

/** A state opens the dialog with its fields and result (the stub core's `AddTokenPreset`). */
export interface AddTokenStart extends AddTokenFields {
  phase: Exclude<AddTokenPhase, { kind: "adding" }>;
}

const CONTRACT = /^0x[0-9a-fA-F]{40}$/;

/** The contract as the core takes it (`EvmAddress::parse`), or `null`. */
export function contractOf(text: string): string | null {
  const trimmed = text.trim();
  return CONTRACT.test(trimmed) ? trimmed : null;
}

/** The words under the contract field: an empty field says nothing yet. */
export function contractError(text: string, refused: unknown): string | undefined {
  if (refused === "NotAContract") return "wl.tok.err.contract";
  if (text.trim() === "" || contractOf(text) !== null) return undefined;
  return "wl.tok.err.contract";
}

const REASONS: Record<string, string> = {
  NotAToken: "wl.tok.err.notToken",
  TokenListed: "wl.tok.err.listed",
  TokenLimit: "wl.tok.err.limit",
  NetworkUnavailable: "rn.err.rpc",
};

/** The banner of a refusal; `null` for the one shown under the field. */
export function refusalOf(error: unknown): string | null {
  if (error === "NotAContract") return null;
  return (typeof error === "string" ? REASONS[error] : undefined) ?? "wl.error.text";
}
