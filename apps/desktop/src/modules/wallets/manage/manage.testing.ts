import { fireEvent, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { demoProfiles } from "../../../core/stub/profiles-demo";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../testing";

export const DEMO = demoWallets("normal");
export const PASSWORD = "fictional-pass-1234";

/** Opens the «⋯» menu of the row with this label and picks an item. */
export async function rowMenu(label: string, item: string) {
  const row = (await screen.findByText(label)).closest("tr") as HTMLElement;
  fireEvent.keyDown(within(row).getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

/** The wallets screen over the demo wallets and profiles; returns the fake wallets service. */
export function openManaged() {
  const wallets = fakeWallets(DEMO);
  const profiles = {
    list: () => Promise.resolve(demoProfiles("normal")),
    groups: vi.fn(),
    createGroup: vi.fn(),
    renameGroup: vi.fn(),
    deleteGroup: vi.fn(),
    create: vi.fn(),
    move: vi.fn(),
    deletion: vi.fn(),
    remove: vi.fn(),
    page: vi.fn(),
    saveNotes: vi.fn(),
    update: vi.fn(),
    addAccount: vi.fn(),
    updateAccount: vi.fn(),
    removeAccount: vi.fn(),
    revealSecret: vi.fn(),
    onRevealExpired: vi.fn(),
  };
  openWallets({ wallets, profiles });
  return wallets;
}
