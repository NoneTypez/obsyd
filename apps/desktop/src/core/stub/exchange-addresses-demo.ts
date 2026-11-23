import type { DepositAddressList, DepositRow } from "../deposits-service";
import { demoAccounts } from "./exchange-accounts-demo";
import { seededRandom as rng } from "./fixtures";
import { demoAddress } from "./wallets-demo";

// The deposit addresses of the reference exchange card (prototype data.js `exAddr`, `exCsv`, `exPull`,
// `exSharedWith`): the twelve rows of `normal` (five without an address), 640 of `many` by the same seeded
// generator, the three of `long`. Addresses are cut as the prototype draws them; all of them are fictional.
type Source = DepositRow["source"];
type Raw = [
  wallet: string,
  chain: string,
  account: string,
  address: string,
  memo: string,
  source: string,
];

const NORMAL: Raw[] = [
  ["Farm 014 · EVM", "evm", "a1", "0x4b19…70ae", "", "manual"],
  ["Farm 007 · SOL", "solana", "a2", "9fRc…Xk2p", "", "csv"],
  ["Farm 022 · EVM", "evm", "a3", "0xc6a0…2e51", "", "csv"],
  ["Farm 031 · TON", "ton", "a4", "UQDp…k7Rw", "5092841", "api"],
  ["Farm 009 · EVM", "evm", "a5", "0x81fd…b043", "", "api"],
  ["Farm 009 · ATOM", "cosmos", "a5", "cosmos…m4qt", "1184907", "manual"],
  ["Farm 014 · SOL", "solana", "a1", "H3qW…p9Ne", "", "csv"],
  ["Farm 040 · SUI", "sui", "a6", "0x2e77…a9d1", "", "manual"],
  ["Farm 007 · EVM", "evm", "a2", "0x9a03…f5c8", "", "api"],
  ["Farm 040 · EVM", "evm", "a6", "", "", ""],
  ["Farm 043 · EVM", "evm", "a6", "", "", ""],
  ["Farm 051 · EVM", "evm", "a3", "", "", ""],
  ["Pool 0412", "evm", "a4", "", "", ""],
  ["Pool 0413", "solana", "a4", "", "", ""],
];

const LONG: Raw[] = [
  [
    "Arbitrum One liquidity farming wallet · second batch · do not use for claims",
    ...["evm", "l1", "0x4b19…70ae", "", "manual"],
  ] as Raw,
  [
    "Farm 031 · TON",
    "ton",
    "l1",
    "UQDpk7Rw6f2Zq9LmN4xTbV8cYhE1sJ3aWdK5oPuIgXy0rMnB",
    "5092841770216345",
    "api",
  ],
  ["Farm 040 · EVM", "evm", "l2", "", "", ""],
];

const CHAIN_LABEL: Record<string, string> = {
  evm: "EVM",
  bitcoin: "BTC",
  solana: "SOL",
  cosmos: "ATOM",
  ton: "TON",
  sui: "SUI",
};
const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
// The network a reference row of each family stands in: EVM rows are Arbitrum One (the reference dialog).
const NETWORK_OF: Record<string, [key: string, name: string]> = {
  evm: ["evm:42161", "Arbitrum"],
  bitcoin: ["bitcoin", "Bitcoin"],
  solana: ["solana", "Solana"],
  cosmos: ["cosmos", "Cosmos Hub"],
  ton: ["ton", "TON"],
  sui: ["sui", "Sui"],
};

function many(): Raw[] {
  return Array.from({ length: 640 }, (_, i) => {
    const r = rng(4000 + i);
    const chain = NETWORKS[i % 6] ?? "evm";
    const missing = i % 9 === 4;
    const wallet = `Farm ${String(Math.floor(i / 6) + 1).padStart(3, "0")} · ${CHAIN_LABEL[chain]}`;
    const address = missing ? "" : demoAddress(chain, r);
    const memo =
      !missing && (chain === "ton" || chain === "cosmos")
        ? String(1000000 + Math.round(r() * 8999999))
        : "";
    const source = missing ? "" : (["manual", "csv", "api"][i % 3] ?? "");
    return [wallet, chain, `a${1 + (i % 6)}`, address, memo, source];
  });
}

function row(raw: Raw, index: number, prefix: string, labels: Map<string, string>): DepositRow {
  const [wallet, chain, account, address, memo, source] = raw;
  const [network, networkName] = NETWORK_OF[chain] ?? ["evm:42161", "Arbitrum"];
  return {
    id: `${prefix}${index}`,
    walletId: `w-${prefix}${index}`,
    wallet,
    walletAddress: `fictional-${prefix}${index}`,
    chain,
    accountId: account,
    account: labels.get(account) ?? account,
    network,
    networkName,
    address: address || null,
    memo: memo || null,
    source: (source || null) as Source,
  };
}

/** The reference addresses of one state: `normal`, `many` (640 rows) or `long`. */
export function demoAddresses(kind: "normal" | "many" | "long"): DepositAddressList {
  const accounts = demoAccounts(kind === "long" ? "long" : "normal");
  const labels = new Map(accounts.map((a) => [a.id, a.label]));
  const raws = kind === "many" ? many() : kind === "long" ? LONG : NORMAL;
  const prefix = kind === "many" ? "dm" : kind === "long" ? "dl" : "d";
  const rows = raws.map((raw, i) => row(raw, i, prefix, labels));
  return {
    rows,
    wallets: rows.map((r) => ({
      id: r.walletId,
      label: r.wallet,
      address: r.walletAddress,
      chain: r.chain,
    })),
    accounts: accounts.map((a) => ({ id: a.id, label: a.label, kind: a.kind })),
    networks: Object.entries(NETWORK_OF).map(([family, [key, name]]) => ({ key, name, family })),
  };
}

/** The reference CSV import: the file, its rows and the report (prototype `exCsv`). */
export const DEMO_CSV = {
  file: "binance-deposit-addresses.csv",
  lines: 45,
  accepted: 41,
  refused: [
    { line: 7, reason: "format" },
    { line: 19, reason: "duplicate" },
    { line: 33, reason: "unknownWallet" },
    { line: 36, reason: "shared" },
  ],
} as const;

/** The reference pull: 31 of 64 sub-accounts checked, 22 addresses found (prototype `exPull`). */
export const DEMO_PULL = { done: 31, total: 64, found: 22 } as const;

/** The wallet the reference `addr-edit-dup` names as the owner (prototype `exSharedWith`). */
export const DEMO_SHARED_WITH = "Farm 007 · EVM";
