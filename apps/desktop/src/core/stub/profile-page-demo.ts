import type { ProfilePage } from "../profiles-service";

// The profile of the reference card (prototype data.js `profileDetail`, compared by `profile-page-demo.test.ts`).
// Fictional addresses, already cut as the prototype draws them; values in cents; a demo time without a zone.

/** The id of the demo profile the reference card shows («Farm 014» of the demo list). */
export const DEMO_PROFILE_ID = "farm014";

const usd = (cents: number) => ({ raw: String(cents), decimals: 2 });

const WALLETS: ProfilePage["wallets"] = [
  { chain: "evm", address: "0x7a3e…f21c", usd: usd(1428000) },
  { chain: "solana", address: "7xKq…9vRt", usd: usd(512000) },
  { chain: "sui", address: "0x5a1d…b6c5", usd: usd(118000) },
];

const ACCOUNTS: [string, string][] = [
  ["twitter", "farm014_x"],
  ["discord", "farm014#2210"],
  ["telegram", "@farm014"],
  ["email", "farm014@mailbox.example"],
  ["github", "farm014-dev"],
];

const PROJECTS: [string, number, number, string][] = [
  ["Nebula L2", 6, 8, "claim"],
  ["Helix Lend", 3, 6, "active"],
  ["Orbit Bridge", 5, 7, "active"],
  ["Prism Perps", 0, 5, "new"],
];

const NOTES =
  "Main farm profile. Season 2 snapshot expected mid-December. Keep bridge volume under the weekly cap; do not touch the Sui wallet before the claim opens.";

function normal(): ProfilePage {
  return {
    wallets: WALLETS,
    accounts: ACCOUNTS.map(([kind, login], index) => ({
      id: `acc${index + 1}`,
      kind,
      login,
      stored: true,
    })),
    proxy: {
      id: "p1",
      scheme: "socks5",
      host: "198.51.100.24",
      port: 1080,
      login: "user14",
      stored: true,
      state: "ok",
      replyMs: 182,
    },
    browser: { sizeMb: 184, lastUsed: "2026-11-13T21:10:00" },
    projects: PROJECTS.map(([name, done, total, status], index) => ({
      id: `pj${index + 1}`,
      name,
      status,
      tasks: { done, total },
    })),
    notes: NOTES,
  };
}

/** The tabs of the demo profile in a reference state: `empty` has no accounts, proxy, browser, projects or notes. */
export function demoProfilePage(state: string | undefined): ProfilePage {
  if (state !== "empty") return normal();
  return { wallets: WALLETS, accounts: [], proxy: null, browser: null, projects: [], notes: "" };
}
