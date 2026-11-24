import type { BatchOp, BatchPreview, BatchRequest, BatchSkip } from "../batch-service";
import { demoAddresses } from "./exchange-addresses-demo";
import { seededRandom } from "./fixtures";
import { EXCHANGE_NAMES } from "./stub-transfer-targets";
import { accountOf, optionsOf, walletsOf } from "./stub-transfers";
import { amountFor, fitOf, parseAmount } from "./transfer-amount";
import { type DemoWallet, hasAddress, reserveOf, walletBalance } from "./transfer-demo";
import { demoAddress, demoWallets } from "./wallets-demo";

// The batch of the reference (prototype screens/batch.js `prepare`, data.js `D.batch`, txdata.js; the test compares
// with the prototype): the twelve static operations when no transfer is named, otherwise the transfer of the dialog
// with the prototype's smart amount. Demo values in floats and cents, as the prototype computes them.

const ETH_CENTS = 341280;
const PRICE: Record<string, number> = { ETH: 341280, USDC: 100, SOL: 21435, BTC: 9742000 };
const GAS: Record<string, number> = {
  evm: 240,
  solana: 2,
  bitcoin: 150,
  ton: 5,
  sui: 3,
  cosmos: 4,
};
const ALL_WORDS = ["all", "max", "всё", "все"];

/** A float of the demo as digits and a scale. */
function exact(value: number) {
  const [whole = "0", fraction = ""] = String(Number(value.toFixed(8))).split(".");
  return { raw: BigInt(`${whole}${fraction}`).toString(), decimals: fraction.length };
}

const cents = (value: number) => ({ raw: String(Math.round(value)), decimals: 2 });

function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** The stable fictional address of txdata.js `fake`. */
function fake(chain: string, seed: string): string {
  const h = (hash(seed) * 2654435761) >>> 0;
  const hex = h.toString(16).padStart(8, "0");
  const b36 = h.toString(36).toUpperCase().padStart(6, "0");
  if (chain === "evm" || chain === "sui") return `0x${hex.slice(0, 4)}…${hex.slice(4)}`;
  const cut = `${b36.slice(0, 4)}…${b36.slice(-4)}`;
  return chain === "bitcoin" ? `bc1q${cut}` : cut;
}

function depositAddress(wallet: DemoWallet, exchange: string): string {
  if (exchange === "binance") {
    const rows = [...demoAddresses("normal").rows, ...demoAddresses("many").rows];
    const row = rows.find((r) => r.wallet === wallet.label && r.address !== null);
    if (row?.address) return row.address;
  }
  return fake(wallet.chain, wallet.id + exchange);
}

let listed: Map<string, string> | null = null;
function walletAddress(wallet: DemoWallet): string {
  listed ??= new Map(
    (["normal", "many", "long"] as const).flatMap((kind) =>
      demoWallets(kind).map((row) => [row.id, row.address] as const),
    ),
  );
  return listed.get(wallet.id) ?? fake(wallet.chain, wallet.id);
}

function totals(ops: BatchOp[]) {
  const sum = (pick: (op: BatchOp) => number) => ops.reduce((s, op) => s + pick(op), 0);
  return { total: sum((op) => Number(op.usd.raw)), gas: sum((op) => Number(op.feeUsd.raw)) };
}

function previewOf(request: BatchRequest, ops: BatchOp[], skipped: BatchSkip[], asset: string) {
  const { total, gas } = totals(ops);
  const preview: BatchPreview = {
    direction: request.direction,
    exchange: request.exchange,
    asset,
    ops,
    skipped,
    totalUsd: cents(total),
    feesUsd: cents(gas),
    recipients: ops.length,
  };
  return preview;
}

/** The twelve operations of data.js `D.batch`, and its three skipped wallets. */
export function staticBatch(request: BatchRequest): BatchPreview {
  const ops: BatchOp[] = Array.from({ length: 12 }, (_, i) => {
    const r = seededRandom(300 + i);
    demoAddress("evm", r);
    const to = demoAddress("evm", r);
    const amountCents = 15000 + Math.round(r() * 40000);
    const gasCents = 180 + Math.round(r() * 240);
    return {
      walletId: `b${i}`,
      from: `Farm ${String(i * 3 + 1).padStart(3, "0")} · EVM`,
      to,
      amount: exact(Math.round((amountCents / ETH_CENTS) * 10000) / 10000),
      usd: cents(amountCents),
      feeUsd: cents(gasCents),
    };
  });
  const skipped: BatchSkip[] = [
    { label: "Farm 040 · EVM", reason: "noAddress" },
    { label: "Farm 043 · EVM", reason: "noAddress" },
    { label: "Pool 0417", reason: "lowGas" },
  ];
  return previewOf(request, ops, skipped, "ETH");
}

/** The transfer of the dialog as the prototype's `prepare` builds it. */
export function dynamicBatch(request: BatchRequest): BatchPreview {
  const deposit = request.direction === "deposit";
  const options = optionsOf(request);
  const token = options.tokens.find((t) => t.key === request.token) ?? options.tokens[0];
  if (!token) return previewOf(request, [], [], "");
  const parsed = parseAmount(request.amount, ALL_WORDS, token.decimals);
  if (typeof parsed === "string") throw "AmountSyntax";
  const wallets = walletsOf(request);
  const available = token.available
    ? Number(token.available.raw) / 10 ** token.available.decimals
    : 0;
  const reserve = deposit ? reserveOf(token.asset) : 0;
  const skipped: BatchSkip[] = deposit
    ? wallets
        .filter((w) => !hasAddress(w, request.exchange))
        .map((w) => ({ label: w.label, reason: "noAddress" }))
    : [];
  const sending = deposit ? wallets.filter((w) => hasAddress(w, request.exchange)) : wallets;
  const account = accountOf(request);
  const ops: BatchOp[] = [];
  for (const wallet of sending) {
    const balance = deposit ? walletBalance(wallet, token.asset) : available;
    const draw = { roll: request.roll, key: wallet.id, maxDecimals: token.decimals, reserve };
    const amount = amountFor(parsed, balance, draw);
    if (fitOf(parsed, amount, balance, reserve) !== "ok") {
      skipped.push({ label: wallet.label, reason: "lowBalance" });
      continue;
    }
    ops.push({
      walletId: wallet.id,
      from: deposit
        ? wallet.label
        : `${EXCHANGE_NAMES[request.exchange] ?? request.exchange} · ${account?.label ?? ""}`,
      to: deposit ? depositAddress(wallet, request.exchange) : walletAddress(wallet),
      amount: exact(amount),
      usd: cents(amount * (PRICE[token.asset] ?? 0)),
      feeUsd: cents(deposit ? (GAS[wallet.chain] ?? 100) : 100),
    });
  }
  return previewOf(request, ops, skipped, token.asset);
}

/** Whether the request names a transfer of the dialog (the reference's `amt`), or is the static demo. */
export const isDynamic = (request: BatchRequest) => request.amount !== "";
