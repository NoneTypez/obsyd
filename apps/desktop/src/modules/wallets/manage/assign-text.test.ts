import { describe, expect, it } from "vitest";
import strings from "../../../core/i18n/strings.json";
import type { WalletRow } from "../../../core/wallets-service";
import { conflictOf, conflictText, DEMO_NETWORK, DEMO_PROFILE } from "./assign-text";

const wallet = (id: string, chain: string, profileId: string | null): WalletRow => ({
  id,
  chain,
  address: `0x${id}`,
  label: id,
  profile: profileId,
  profileId,
  usd: null,
  updatedAt: null,
});

const ROWS = [
  wallet("a", "evm", "farm"),
  wallet("b", "evm", null),
  wallet("c", "solana", null),
  wallet("d", "evm", null),
  wallet("e", "solana", "other"),
];

describe("the one-wallet-per-network rule in the assign dialog (W05)", () => {
  it("finds the network the profile already holds", () => {
    expect(conflictOf(ROWS, ["b"], "farm")).toBe("evm");
    expect(conflictOf(ROWS, ["c"], "farm")).toBeNull();
  });

  it("finds two chosen wallets of one network", () => {
    expect(conflictOf(ROWS, ["b", "d"], "other")).toBe("evm");
    expect(conflictOf(ROWS, ["b", "c"], "empty")).toBeNull();
  });

  it("does not count a wallet against the profile it already belongs to, nor the pool", () => {
    expect(conflictOf(ROWS, ["a"], "farm")).toBeNull();
    expect(conflictOf(ROWS, ["b", "d"], null)).toBeNull();
  });

  it("names the profile and the network in the catalog sentence", () => {
    const t = (key: string) => strings.en[key as keyof typeof strings.en];
    expect(conflictText(t, "Farm 101", "evm")).toBe(
      "Farm 101 already has an EVM wallet. A profile holds one wallet per network.",
    );
  });

  it("keeps a profile name that holds the network name or a replacement pattern", () => {
    const t = (key: string) => strings.en[key as keyof typeof strings.en];
    expect(conflictText(t, "EVM $& farm", "evm")).toBe(
      "EVM $& farm already has an EVM wallet. A profile holds one wallet per network.",
    );
  });

  it("finds the reference values in both languages (Q59: a design freeze brings placeholders)", () => {
    for (const lang of [strings.en, strings.ru]) {
      expect(lang["wl.asg.error"]).toContain(DEMO_PROFILE);
      expect(lang["wl.asg.error"]).toContain(DEMO_NETWORK);
      expect(lang["wl.asg.error"]).not.toContain("{");
    }
  });
});
