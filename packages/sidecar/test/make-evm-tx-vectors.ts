// Test vectors for the EVM transaction signing of the core (RN01a, ADR 0051), taken from UNMODIFIED viem.
// For each case: `key` is a fictional private key, `tx` the EIP-1559 transaction as the sidecar sends it to
// `sign_request` (numbers as decimal text), `unsigned` the serialized transaction without a signature, `hash`
// the Keccak hash the key signs, `raw` the signed transaction viem produces and `txHash` its hash. RFC 6979 makes
// the signature deterministic, so the core must produce exactly `raw`.
// Run: `node packages/sidecar/test/make-evm-tx-vectors.ts` (writes the JSON next to the Rust code).
// All keys are fictional repeated bytes; the addresses are made up.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeFunctionData,
  erc20Abi,
  type Hex,
  keccak256,
  serializeTransaction,
  type TransactionSerializableEIP1559,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const key = (byte: string): Hex => `0x${byte.repeat(32)}`;
const RECIPIENT = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x2222222222222222222222222222222222222222";
const SPENDER = "0x3333333333333333333333333333333333333333";

interface Case {
  name: string;
  key: Hex;
  tx: TransactionSerializableEIP1559 & { chainId: number; to: Hex };
}

const transfer = (to: Hex, amount: bigint) =>
  encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] });
const approve = (spender: Hex, amount: bigint) =>
  encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] });

const base = {
  type: "eip1559",
  nonce: 7,
  maxPriorityFeePerGas: 1_500_000_000n,
  maxFeePerGas: 30_000_000_000n,
} as const;

const CASES: Case[] = [
  {
    name: "native-ethereum",
    key: key("11"),
    tx: {
      ...base,
      chainId: 1,
      gas: 21_000n,
      to: RECIPIENT,
      value: 10_000_000_000_000_000n,
      data: "0x",
    },
  },
  {
    name: "native-zero-nonce-zero-tip",
    key: key("2b"),
    tx: {
      ...base,
      chainId: 8453,
      nonce: 0,
      maxPriorityFeePerGas: 0n,
      gas: 21_000n,
      to: RECIPIENT,
      value: 1n,
      data: "0x",
    },
  },
  {
    name: "native-large-value",
    key: key("3c"),
    tx: {
      ...base,
      chainId: 56,
      nonce: 1024,
      gas: 21_000n,
      to: RECIPIENT,
      value: 123_456_789_000_000_000_000_000n,
      data: "0x",
    },
  },
  {
    name: "token-transfer-arbitrum",
    key: key("4d"),
    tx: {
      ...base,
      chainId: 42161,
      gas: 65_000n,
      to: TOKEN,
      value: 0n,
      data: transfer(RECIPIENT, 25_000_000n),
    },
  },
  {
    name: "token-approve-optimism",
    key: key("5e"),
    tx: {
      ...base,
      chainId: 10,
      gas: 50_000n,
      to: TOKEN,
      value: 0n,
      data: approve(SPENDER, 2n ** 256n - 1n),
    },
  },
];

function wire(tx: Case["tx"]) {
  return {
    chainId: tx.chainId,
    nonce: tx.nonce ?? 0,
    maxPriorityFeePerGas: String(tx.maxPriorityFeePerGas),
    maxFeePerGas: String(tx.maxFeePerGas),
    gas: String(tx.gas),
    to: tx.to,
    value: String(tx.value),
    data: tx.data ?? "0x",
  };
}

async function vector(item: Case) {
  const unsigned = serializeTransaction(item.tx);
  const raw = await privateKeyToAccount(item.key).signTransaction(item.tx);
  return {
    name: item.name,
    key: item.key,
    tx: wire(item.tx),
    unsigned,
    hash: keccak256(unsigned),
    raw,
    txHash: keccak256(raw),
  };
}

export async function makeVectors() {
  return {
    about:
      "EIP-1559 transactions signed by unmodified viem with fictional keys (repeated bytes); addresses are made up.",
    vectors: await Promise.all(CASES.map(vector)),
  };
}

const target = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../apps/desktop/src-tauri/src/signer/evm/tx_vectors.json",
);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(target, `${JSON.stringify(await makeVectors(), null, 2)}\n`);
  console.log(`wrote ${target}`);
}
