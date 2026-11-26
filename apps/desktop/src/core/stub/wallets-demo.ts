import type { WalletRow } from "../wallets-service";
import { seededRandom as rng } from "./fixtures";

// The demo wallets of the reference, built the way prototype/data.js builds them (its seeded generator, ported
// here; `wallets-demo.test.ts` runs the prototype and compares). Fictional names and addresses, already shortened
// as the reference shows them. Times carry no zone, so they read as local time and show 21:42 on any machine.

const NOW = "2026-11-13T21:42:00";
const EARLIER = "2026-11-13T20:58:00";
const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"] as const;
type Chain = (typeof NETWORKS)[number];
/** The short network names of the demo wallet labels (prototype data.js `CHAIN_LABEL`). */
export const CHAIN_LABEL: Record<Chain, string> = {
  evm: "EVM",
  bitcoin: "BTC",
  solana: "SOL",
  cosmos: "ATOM",
  ton: "TON",
  sui: "SUI",
};
const HEX = "0123456789abcdef";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** A fictional address of the prototype generator (data.js `addr`), already cut as the prototype draws it. */
export function demoAddress(chain: string, r: () => number): string {
  const pick = (alphabet: string, n: number) => {
    let out = "";
    for (let i = 0; i < n; i++) out += alphabet[Math.floor(r() * alphabet.length)];
    return out;
  };
  if (chain === "evm" || chain === "sui") return `0x${pick(HEX, 4)}…${pick(HEX, 4)}`;
  if (chain === "bitcoin") return `bc1q${pick(B58, 2).toLowerCase()}…${pick(B58, 3).toLowerCase()}`;
  if (chain === "cosmos") return `cosmos…${pick(B58, 4).toLowerCase()}`;
  if (chain === "ton") return `UQ${pick(B58, 2)}…${pick(B58, 4)}`;
  return `${pick(B58, 4)}…${pick(B58, 4)}`;
}

function row(
  id: string,
  chain: string,
  label: string,
  profile: string | null,
  cents: number,
  addressText: string,
  updatedAt: string,
): WalletRow {
  const usd = { raw: String(cents), decimals: 2 };
  // The demo profiles are named by their name without spaces («Farm 014» is `farm014`, profiles-demo.ts).
  const profileId = profile === null ? null : profile.toLowerCase().replace(/[^a-z0-9]/g, "");
  return { id, chain, address: addressText, label, profile, profileId, usd, updatedAt };
}

const FIXED: [Chain, string, string | null, number][] = [
  ["evm", "Farm 014 · EVM", "Farm 014", 1428000],
  ["solana", "Farm 007 · SOL", "Farm 007", 984500],
  ["bitcoin", "Cold storage · BTC", "Cold storage", 812000],
  ["evm", "Farm 022 · EVM", "Farm 022", 690500],
  ["ton", "Farm 031 · TON", "Farm 031", 473000],
  ["evm", "Farm 009 · EVM", "Farm 009", 421800],
  ["sui", "Farm 040 · SUI", "Farm 040", 318200],
  ["cosmos", "Farm 018 · ATOM", "Farm 018", 287400],
  ["evm", "Pool 0412", null, 120400],
  ["solana", "Pool 0413", null, 98000],
  ["evm", "Pool 0414", null, 41200],
  ["sui", "Pool 0415", null, 0],
  ["ton", "Pool 0416", null, 15600],
  ["evm", "Pool 0417", null, 0],
];

function normal(): WalletRow[] {
  const r = rng(77);
  return FIXED.map(([chain, label, profile, cents], i) => {
    const text = i === 0 ? "0x7a3e…f21c" : demoAddress(chain, r);
    return row(`w${i}`, chain, label, profile, cents, text, i % 5 === 4 ? EARLIER : NOW);
  });
}

function long(): WalletRow[] {
  return [
    row(
      "wl0",
      "evm",
      "Arbitrum One liquidity farming wallet · second batch · do not use for claims",
      "Nebula Layer-2 retroactive claim profile, first wave, EU region",
      1428000,
      "0x7a3e…f21c",
      NOW,
    ),
    row(
      "wl1",
      "solana",
      "Solana validator rewards and staking wallet (do not touch)",
      "Farm 007",
      984500,
      "7xKq…9vRt",
      NOW,
    ),
    row(
      "wl2",
      "bitcoin",
      "Cold storage — bitcoin savings 2024 hardware backup",
      null,
      812000,
      "bc1q…8m2k",
      NOW,
    ),
  ];
}

function many(): WalletRow[] {
  return Array.from({ length: 1200 }, (_, i) => {
    const r = rng(900 + i);
    const chain = NETWORKS[i % 6] ?? "evm";
    const farm = `Farm ${String(Math.floor(i / 6) + 1).padStart(3, "0")}`;
    const text = demoAddress(chain, r);
    const cents = Math.round(1428000 * 0.996 ** i * (0.7 + r() * 0.6));
    const profile = i % 9 === 0 ? null : farm;
    const label = `${farm} · ${CHAIN_LABEL[chain]}`;
    return row(`wm${i}`, chain, label, profile, cents, text, i % 7 === 0 ? EARLIER : NOW);
  });
}

/** The wallets of the reference list states: `normal` (14), `long` (3) and `many` (1200). */
export function demoWallets(kind: "normal" | "long" | "many"): WalletRow[] {
  if (kind === "long") return long();
  return kind === "many" ? many() : normal();
}
