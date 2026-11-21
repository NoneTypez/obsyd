// The recorded Solana RPC answers for N04 (ADR 0055), in the shape solana-rpc.publicnode.com gave on 2026-11-21
// (`jsonParsed`, transactions of version 1): the `result` of each question, keyed so a local node can answer a
// JSON-RPC batch. The sidecar tests and the core's integration tests serve the same file. Run:
// `node packages/sidecar/test/make-sol-data-fixtures.ts`. The wallet and the other party are the addresses of the
// RFC 8032 test keys; every token account, signature, amount and time is fictional.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const WALLET = "FVen3X669xLzsi6N2V91DoiyzHzg1uAgqiT8jZ9nS96Z";
export const OTHER = "586Z7H2vpX9qNhN2T4e9Utugie3ogjbxzGaMtM3E6HR5";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SYSTEM = "11111111111111111111111111111111";
const GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const OUT = new URL("./fixtures/sol-data/answers.json", import.meta.url);
const START = 1_795_000_000;
const SLOT = 472_000_000;
/** The node writes u64::MAX as a bare JSON number, beyond the exact range of a float: the reader must not care. */
const RENT_EPOCH = "rent-epoch-u64-max";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes: number[]): string {
  let number = bytes.reduce((n, byte) => n * 256n + BigInt(byte), 0n);
  let text = "";
  while (number > 0n) {
    text = ALPHABET[Number(number % 58n)] + text;
    number /= 58n;
  }
  return "1".repeat(bytes.findIndex((b) => b !== 0)) + text;
}

/** A fictional signature (64 bytes) and account (32 bytes) per number. */
export const signature = (n: number) =>
  base58(Array.from({ length: 64 }, (_, i) => (n + i) % 256 || 1));
const account = (n: number) => base58(Array.from({ length: 32 }, (_, i) => (n * 7 + i) % 256 || 1));
export const WALLET_USDC = account(1);
const OTHER_USDC = account(2);
const SPAM_MINT = account(3);
const WALLET_SPAM = account(4);

type Balance = { index: number; mint: string; owner: string; amount: bigint; decimals: number };
const tokenBalance = (b: Balance) => ({
  accountIndex: b.index,
  mint: b.mint,
  owner: b.owner,
  programId: TOKEN_PROGRAM,
  uiTokenAmount: {
    amount: b.amount.toString(),
    decimals: b.decimals,
    uiAmount: Number(b.amount) / 10 ** b.decimals,
    uiAmountString: (Number(b.amount) / 10 ** b.decimals).toString(),
  },
});

interface Tx {
  n: number;
  keys: string[];
  pre: bigint[];
  post: bigint[];
  fee: bigint;
  err?: unknown;
  tokens?: { pre: Balance[]; post: Balance[] };
}

function transaction(tx: Tx) {
  return {
    blockTime: START - tx.n * 60,
    meta: {
      computeUnitsConsumed: 450,
      costUnits: 1_481,
      err: tx.err ?? null,
      fee: tx.fee,
      innerInstructions: [],
      logMessages: [],
      postBalances: tx.post,
      postTokenBalances: (tx.tokens?.post ?? []).map(tokenBalance),
      preBalances: tx.pre,
      preTokenBalances: (tx.tokens?.pre ?? []).map(tokenBalance),
      rewards: [],
      status: tx.err ? { Err: tx.err } : { Ok: null },
    },
    slot: SLOT - tx.n,
    transaction: {
      message: {
        accountKeys: tx.keys.map((pubkey, i) => ({
          pubkey,
          signer: i === 0,
          source: "transaction",
          writable: pubkey !== SYSTEM,
        })),
        instructions: [],
        recentBlockhash: account(90),
      },
      signatures: [signature(tx.n)],
    },
    transactionIndex: tx.n,
    version: 1,
  };
}

const SOL = 1_000_000_000n;
const usdc = (index: number, owner: string, amount: bigint): Balance => ({
  index,
  mint: USDC,
  owner,
  amount,
  decimals: 6,
});

/** 1: 1.5 SOL from the other party; 2: 0.2 SOL to it; 3: a failed send (fee only); 4: 10 USDC out; 5: 25 USDC in
 * (the wallet is not in the keys, only its token account); 6: 1000 units of an unlisted mint; 7: no transaction
 * at the node; 8–27: dust of n lamports in. */
const TXS: Tx[] = [
  {
    n: 1,
    keys: [OTHER, WALLET, SYSTEM],
    pre: [9n * SOL, 0n, 1n],
    post: [9n * SOL - (15n * SOL) / 10n - 5000n, (15n * SOL) / 10n, 1n],
    fee: 5000n,
  },
  {
    n: 2,
    keys: [WALLET, OTHER, SYSTEM],
    pre: [(15n * SOL) / 10n, 0n, 1n],
    post: [(13n * SOL) / 10n - 5000n, (2n * SOL) / 10n, 1n],
    fee: 5000n,
  },
  {
    n: 3,
    keys: [WALLET, OTHER, SYSTEM],
    pre: [(13n * SOL) / 10n - 5000n, 0n, 1n],
    post: [(13n * SOL) / 10n - 10_000n, 0n, 1n],
    fee: 5000n,
    err: { InstructionError: [0, { Custom: 1 }] },
  },
  {
    n: 4,
    keys: [WALLET, WALLET_USDC, OTHER_USDC, TOKEN_PROGRAM],
    pre: [SOL, 2_039_280n, 2_039_280n, 1n],
    post: [SOL - 5000n, 2_039_280n, 2_039_280n, 1n],
    fee: 5000n,
    tokens: {
      pre: [usdc(1, WALLET, 50_000_000n), usdc(2, OTHER, 0n)],
      post: [usdc(1, WALLET, 40_000_000n), usdc(2, OTHER, 10_000_000n)],
    },
  },
  {
    n: 5,
    keys: [OTHER, OTHER_USDC, WALLET_USDC, TOKEN_PROGRAM],
    pre: [SOL, 2_039_280n, 2_039_280n, 1n],
    post: [SOL - 5000n, 2_039_280n, 2_039_280n, 1n],
    fee: 5000n,
    tokens: {
      pre: [usdc(1, OTHER, 25_000_000n), usdc(2, WALLET, 40_000_000n)],
      post: [usdc(1, OTHER, 0n), usdc(2, WALLET, 65_000_000n)],
    },
  },
  {
    n: 6,
    keys: [OTHER, WALLET, WALLET_SPAM, SPAM_MINT, TOKEN_PROGRAM],
    pre: [SOL, SOL, 0n, 1n, 1n],
    post: [SOL - 2_044_280n, SOL, 2_039_280n, 1n, 1n],
    fee: 5000n,
    tokens: {
      pre: [],
      post: [{ index: 2, mint: SPAM_MINT, owner: WALLET, amount: 1000n, decimals: 0 }],
    },
  },
  ...Array.from({ length: 20 }, (_, i): Tx => {
    const n = i + 8;
    return {
      n,
      keys: [OTHER, WALLET, SYSTEM],
      pre: [SOL, SOL, 1n],
      post: [SOL - 5000n - BigInt(n), SOL + BigInt(n), 1n],
      fee: 5000n,
    };
  }),
];

const signatureInfo = (n: number) => ({
  blockTime: START - n * 60,
  confirmationStatus: "finalized",
  err: TXS.find((t) => t.n === n)?.err ?? null,
  memo: null,
  signature: signature(n),
  slot: SLOT - n,
});

/** Pages of 10 signatures (the sidecar's `PAGE`): 1–10, 11–20 and the last 21–27. */
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => signatureInfo(from + i));
const transactions: Record<string, unknown> = {};
for (const tx of TXS) transactions[signature(tx.n)] = transaction(tx);
transactions[signature(7)] = null;

const tokenAccount = (pubkey: string, mint: string, amount: bigint, decimals: number) => ({
  account: {
    data: {
      parsed: {
        info: {
          isNative: false,
          mint,
          owner: WALLET,
          state: "initialized",
          tokenAmount: {
            amount: amount.toString(),
            decimals,
            uiAmount: Number(amount) / 10 ** decimals,
            uiAmountString: (Number(amount) / 10 ** decimals).toString(),
          },
        },
        type: "account",
      },
      program: "spl-token",
      space: 165,
    },
    executable: false,
    lamports: 2_039_280,
    owner: TOKEN_PROGRAM,
    rentEpoch: RENT_EPOCH,
    space: 165,
  },
  pubkey,
});

const context = { apiVersion: "3.1.4", slot: SLOT };
const answers = {
  about:
    "Recorded in the shape of solana-rpc.publicnode.com (2026-11-21, jsonParsed, transactions of version 1); getMultipleAccounts lists its accounts by address (a node answers them in the order asked, null for none); the wallet and the other party are RFC 8032 test-key addresses, every token account, signature, amount and time is fictional. Written by test/make-sol-data-fixtures.ts.",
  wallet: WALLET,
  other: OTHER,
  walletUsdc: WALLET_USDC,
  usdc: USDC,
  usdt: USDT,
  genesis: GENESIS,
  getMultipleAccounts: {
    context,
    value: {
      [WALLET]: {
        data: ["", "base64"],
        executable: false,
        lamports: 1_234_567_890,
        owner: SYSTEM,
        rentEpoch: RENT_EPOCH,
        space: 0,
      },
      [OTHER]: null,
    },
  },
  getTokenAccountsByOwner: {
    [WALLET]: {
      context,
      value: [
        tokenAccount(WALLET_USDC, USDC, 65_000_000n, 6),
        tokenAccount(WALLET_SPAM, SPAM_MINT, 1000n, 0),
      ],
    },
    [OTHER]: { context, value: [] },
  },
  getSignaturesForAddress: {
    [WALLET]: {
      first: range(1, 10),
      [signature(10)]: range(11, 20),
      [signature(20)]: range(21, 27),
    },
    [WALLET_USDC]: { first: [signatureInfo(5), signatureInfo(4)] },
  },
  getTransaction: transactions,
};

const text = JSON.stringify(
  answers,
  (_key, value) => (typeof value === "bigint" ? Number(value) : value),
  2,
);
writeFileSync(OUT, `${text.replaceAll(`"${RENT_EPOCH}"`, "18446744073709551615")}\n`);
// The file is checked by Biome like the code: written in its format, so a rerun changes nothing.
spawnSync("pnpm", ["biome", "format", "--write", fileURLToPath(OUT)], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
