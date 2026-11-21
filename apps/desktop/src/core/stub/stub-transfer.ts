import type { TransferQuote, TransferService } from "../transfer-service";

/** The shape of `modules/wallets/send` `SendStart` (the stub core does not import modules). */
export interface SendPreset {
  fields: { to: string; asset: string; amount: string };
  assets: { value: string; network: string; asset: string; label: string }[];
  quote: { kind: "ready"; quote: TransferQuote };
  phase?:
    | { kind: "form" }
    | { kind: "signing" }
    | { kind: "sent"; hash: string; amount: string; asset: string };
}

// The reference (prototype `screens/wallets.js` `send`): made-up recipient, 0.40 ETH, the assets of its select.
const RECIPIENT = "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8";
const ASSETS = ["ETH", "USDC", "ARB", "OP"].map((asset) => ({
  value: `evm:1|${asset}`,
  network: "evm:1",
  asset,
  label: asset,
}));
/** A fictional hash the screen shortens to the reference's `0x9c4e…71ab`. */
export const DEMO_HASH = `0x9c4e${"0".repeat(56)}71ab`;
// 0.00040005 ETH at $1.37: the reference shows 0.0004 ETH · $1.37.
const FEE_WEI = 400_050_000_000_000n;
const WEI = 10n ** 18n;

/** The amount as typed in wei, or `null` when it is not a plain decimal of at most 18 digits after the point. */
function weiOf(amount: string): bigint | null {
  const match = /^(\d*)(?:\.(\d{0,18}))?$/.exec(amount.trim());
  if (!match || amount.trim() === "") return null;
  const fraction = (match[2] ?? "").padEnd(18, "0");
  return BigInt(match[1] || "0") * WEI + BigInt(fraction);
}

function quoteOf(amount: string, native: boolean): TransferQuote {
  const wei = weiOf(amount);
  return {
    fee: { raw: FEE_WEI.toString(), decimals: 18 },
    feeUsd: { raw: "137", decimals: 2 },
    symbol: "ETH",
    total: native && wei !== null ? { raw: (wei + FEE_WEI).toString(), decimals: 18 } : null,
  };
}

const REFERENCE: SendPreset = {
  fields: { to: RECIPIENT, asset: "evm:1|ETH", amount: "0.40" },
  assets: ASSETS,
  quote: { kind: "ready", quote: quoteOf("0.40", true) },
};

/** «Send» of W07 as the reference opens it from `overlay=send|send-error|send-signing|send-done`. */
export function sendPreset(overlay: string | undefined): SendPreset | undefined {
  if (overlay === "send") return REFERENCE;
  if (overlay === "send-error")
    return { ...REFERENCE, fields: { ...REFERENCE.fields, to: "0x12ab…zz" } };
  if (overlay === "send-signing") return { ...REFERENCE, phase: { kind: "signing" } };
  if (overlay === "send-done") {
    return { ...REFERENCE, phase: { kind: "sent", hash: DEMO_HASH, amount: "0.40", asset: "ETH" } };
  }
  return undefined;
}

/** The stand-in: a fixed fee; a transfer takes the demo hash, except in the signing state, where it never ends. */
export function createStubTransfer(overlay: string | undefined): TransferService {
  return {
    quote: (request) => Promise.resolve(quoteOf(request.amount, request.asset === "ETH")),
    send: () =>
      overlay === "send-signing"
        ? new Promise(() => undefined)
        : Promise.resolve({ hash: DEMO_HASH }),
  };
}
