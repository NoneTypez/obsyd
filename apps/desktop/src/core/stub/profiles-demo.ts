import type { GroupRow, ProfileRow, ProxyState } from "../profiles-service";
import { seededRandom as rng } from "./fixtures";

// The demo profiles of the reference, built the way prototype/data.js builds them (its seeded generator, ported
// here; `profiles-demo.test.ts` runs the prototype and compares). Fictional names; values in cents.

const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];

type Fixed = [string, string, string, string[], ProxyState, number, number, number];

function row(fixed: Fixed): ProfileRow {
  const [id, name, group, chains, proxy, cents, done, total] = fixed;
  const usd = { raw: String(cents), decimals: 2 };
  // The wallets of a profile, as prototype txdata.js `T.profileWallets` names them: one per network.
  const walletIds = chains.map((chain) => `${id}:${chain}`);
  return {
    id,
    name,
    groupId: group || null,
    chains,
    walletIds,
    proxy,
    usd,
    tasks: { done, total },
  };
}

const NORMAL: Fixed[] = [
  ["farm014", "Farm 014", "main", ["evm", "solana", "sui"], "ok", 2058000, 14, 18],
  ["farm007", "Farm 007", "main", ["evm", "solana", "ton", "cosmos"], "ok", 1648500, 18, 18],
  ["farm022", "Farm 022", "second", ["evm", "bitcoin"], "fail", 1102000, 9, 18],
  ["farm031", "Farm 031", "second", ["evm", "ton", "sui"], "ok", 873000, 11, 18],
  ["farm009", "Farm 009", "main", ["evm", "solana"], "ok", 721800, 16, 18],
  ["farm040", "Farm 040", "hunt", ["evm", "sui", "cosmos"], "unchecked", 518200, 4, 12],
  ["farm018", "Farm 018", "hunt", ["evm", "cosmos"], "ok", 387400, 6, 12],
  ["farm051", "Farm 051", "", ["evm"], "none", 41200, 0, 12],
];

const LONG: Fixed[] = [
  [
    "l1",
    "Nebula Layer-2 retroactive claim profile, first wave, EU region",
    "main",
    ["evm", "solana", "sui"],
    "ok",
    2058000,
    14,
    18,
  ],
  [
    "l2",
    "Cold storage — long-term holdings (do not use for runs)",
    "cold",
    ["evm", "bitcoin"],
    "none",
    1648500,
    0,
    0,
  ],
  [
    "l3",
    "Farm 022 with a very long profile name that should be cut with an ellipsis",
    "second",
    ["evm", "bitcoin", "solana", "ton", "cosmos", "sui"],
    "fail",
    1102000,
    9,
    18,
  ],
];

const PROXIES: ProxyState[] = ["ok", "ok", "ok", "fail", "unchecked", "none"];

function many(): ProfileRow[] {
  return Array.from({ length: 520 }, (_, i) => {
    const r = rng(500 + i);
    let chains = NETWORKS.filter(() => r() > 0.45);
    if (!chains.length) chains = ["evm"];
    const cents = Math.round(2058000 * 0.992 ** i * (0.8 + r() * 0.4));
    const done = Math.floor(r() * 19);
    const name = `Farm ${String(i + 1).padStart(3, "0")}`;
    const group = ["main", "second", "hunt", ""][i % 4] ?? "";
    return row([`m${i}`, name, group, chains, PROXIES[i % 6] ?? "none", cents, done, 18]);
  });
}

/** The groups of the reference panel and its counts (they belong to the demo vault of 52 profiles). */
export const DEMO_GROUPS: { groups: GroupRow[]; ungrouped: number; total: number } = {
  groups: [
    { id: "main", name: "Main farm", count: 20 },
    { id: "second", name: "Second batch", count: 14 },
    { id: "hunt", name: "Late airdrops", count: 10 },
    { id: "cold", name: "Cold storage", count: 0 },
  ],
  ungrouped: 8,
  total: 52,
};

export function demoProfiles(kind: "normal" | "long" | "many"): ProfileRow[] {
  if (kind === "many") return many();
  return (kind === "long" ? LONG : NORMAL).map(row);
}

/**
 * What goes with a demo profile when it is deleted, as prototype/data.js assumes (its `CASCADE`): every account
 * holds one secret, a password or a token; other profiles take `[1 + i % 3, i % 3]` by their place in the list.
 */
const CASCADE: Record<string, [number, number]> = {
  farm014: [3, 2],
  farm007: [3, 1],
  farm022: [2, 1],
  farm031: [2, 2],
  farm009: [2, 1],
  farm040: [1, 1],
  farm018: [1, 1],
  farm051: [0, 0],
};

/** The passwords and tokens of a demo profile at `index` of its list. */
export function demoSecrets(id: string, index: number): [number, number] {
  return CASCADE[id] ?? [1 + (index % 3), index % 3];
}
