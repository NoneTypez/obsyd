// Balances of Solana wallets with every token they hold (N04, ADR 0055; N09, ADR 0098). Lamports come from one
// `getMultipleAccounts`, tokens from `getTokenAccountsByOwner` of the classic Token program per wallet (the answer
// already lists every mint, so the mints outside the list cost nothing more) and, only for the wallets the core
// names, of the Token-2022 program. `sol.mintMeta` says what a mint is: its decimals and, when it carries the
// Token-2022 metadata extension, its symbol. Every amount is plain digits; the core checks and stores every value.
import { fromNetwork, params, url } from "./evm-data.ts";
import { ErrorCode, type Handler, RpcFailure } from "./rpc.ts";
import {
  ADDRESS,
  type Ask,
  base58,
  type Call,
  list,
  MAX_ADDRESSES,
  MAX_MINTS,
  RATE_WAIT_MS,
  solAsk,
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
  units,
} from "./sol-data.ts";

const MAX_MINT_META = 100;
type Program = "token" | "token2022";
type Other = { mint: string; amount: string; decimals: number; program: Program };

const PROGRAMS: Record<string, Program> = {
  [TOKEN_PROGRAM]: "token",
  [TOKEN_2022_PROGRAM]: "token2022",
};

function decimalsOf(value: unknown): number {
  if (typeof value !== "bigint" || value < 0n || value > 255n) throw new Error("malformed");
  return Number(value);
}

/** Adds one `getTokenAccountsByOwner` answer to the listed sums and to the other mints. */
function addHeld(
  answer: unknown,
  mints: string[],
  program: Program,
  sums: bigint[],
  others: Map<string, Other>,
) {
  for (const item of params(params(answer).value) as unknown as unknown[]) {
    const info = params(params(params(params(params(item).account).data).parsed).info);
    const mint = base58(info.mint, ADDRESS);
    const tokenAmount = params(info.tokenAmount);
    const amount = units(BigInt(String(tokenAmount.amount)));
    const at = mints.indexOf(mint);
    if (at >= 0) {
      sums[at] = (sums[at] ?? 0n) + amount;
      continue;
    }
    if (amount === 0n) continue;
    const before = others.get(mint);
    const decimals = decimalsOf(tokenAmount.decimals);
    const total = (before ? BigInt(before.amount) : 0n) + amount;
    others.set(mint, { mint, amount: String(total), decimals, program });
  }
}

async function balances(
  ask: Ask,
  rpcUrl: string,
  wallets: string[],
  mints: string[],
  wide: string[],
) {
  const options = { encoding: "base64", dataSlice: { offset: 0, length: 0 } };
  const [accounts] = await ask(rpcUrl, [["getMultipleAccounts", [wallets, options]]]);
  const value = params(accounts).value;
  if (!Array.isArray(value) || value.length !== wallets.length) throw new Error("malformed");
  const native = value.map((account) =>
    account === null ? "0" : String(units(params(account).lamports)),
  );
  const owned = (wallet: string, programId: string): Call => [
    "getTokenAccountsByOwner",
    [wallet, { programId }, { encoding: "jsonParsed" }],
  ];
  const classic = await ask(
    rpcUrl,
    wallets.map((wallet) => owned(wallet, TOKEN_PROGRAM)),
  );
  const newer = await ask(
    rpcUrl,
    wide.map((wallet) => owned(wallet, TOKEN_2022_PROGRAM)),
  );
  const tokens: string[][] = [];
  const others: Other[][] = [];
  wallets.forEach((wallet, i) => {
    const sums = mints.map(() => 0n);
    const found = new Map<string, Other>();
    addHeld(classic[i], mints, "token", sums, found);
    const at = wide.indexOf(wallet);
    if (at >= 0) addHeld(newer[at], mints, "token2022", sums, found);
    tokens.push(sums.map(String));
    others.push([...found.values()]);
  });
  return { native, tokens, others };
}

/** The symbol of the Token-2022 metadata extension, if the mint has one. */
function extensionSymbol(info: Record<string, unknown>): string | null {
  const extensions = Array.isArray(info.extensions) ? info.extensions : [];
  for (const extension of extensions) {
    const entry = params(extension);
    if (entry.extension !== "tokenMetadata") continue;
    const symbol = params(entry.state).symbol;
    return typeof symbol === "string" && symbol !== "" ? symbol : null;
  }
  return null;
}

async function mintMeta(ask: Ask, rpcUrl: string, mints: string[]) {
  const [answer] = await ask(rpcUrl, [
    ["getMultipleAccounts", [mints, { encoding: "jsonParsed" }]],
  ]);
  const value = params(answer).value;
  if (!Array.isArray(value) || value.length !== mints.length) throw new Error("malformed");
  return {
    mints: value.map((account) => {
      const program = account === null ? undefined : PROGRAMS[String(params(account).owner)];
      if (!program) return { decimals: null, symbol: null, program: null };
      const parsed = params(params(params(account).data).parsed);
      if (parsed.type !== "mint") return { decimals: null, symbol: null, program: null };
      const info = params(parsed.info);
      return { decimals: decimalsOf(info.decimals), symbol: extensionSymbol(info), program };
    }),
  };
}

export function solFoundHandlers(options = { rateWaitMs: RATE_WAIT_MS }): Record<string, Handler> {
  const ask = solAsk(options);
  return {
    "sol.balances": async (raw) => {
      const p = params(raw);
      const rpcUrl = url(p.rpcUrl);
      const wallets = list(p.addresses, MAX_ADDRESSES);
      const mints = list(p.mints, MAX_MINTS);
      const wide = list(p.token2022 ?? [], MAX_ADDRESSES);
      if (wallets.length === 0 || wide.some((wallet) => !wallets.includes(wallet)))
        throw new RpcFailure(ErrorCode.InvalidParams);
      return fromNetwork(() => balances(ask, rpcUrl, wallets, mints, wide));
    },
    "sol.mintMeta": async (raw) => {
      const p = params(raw);
      const rpcUrl = url(p.rpcUrl);
      const mints = list(p.mints, MAX_MINT_META);
      if (mints.length === 0) throw new RpcFailure(ErrorCode.InvalidParams);
      return fromNetwork(() => mintMeta(ask, rpcUrl, mints));
    },
  };
}
