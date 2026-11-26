import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../../core/i18n/I18nProvider";
import type { ProfileRow } from "../../../core/profiles-service";
import { ServicesProvider } from "../../../core/services";
import { demoProfiles } from "../../../core/stub/profiles-demo";
import type { TransfersService, TransferTargets } from "../../../core/transfers-service";
import type { MenuEntry, MenuItemData } from "../../../ui/Menu";
import { createSelectionStore } from "../../../ui/table/selection";
import { type ProfileActions, useProfileMenu } from "./use-profile-menu";

const BINANCE: TransferTargets = {
  deposit: [{ id: "binance", name: "Binance", state: "ok", missing: 1 }],
  withdraw: [{ id: "binance", name: "Binance", state: "ok", missing: 0 }],
};
const EMPTY: ProfileRow = {
  ...(demoProfiles("normal")[0] as ProfileRow),
  id: "bare",
  chains: [],
  walletIds: [],
};
const ROWS = [...demoProfiles("normal"), EMPTY];
const row = (id: string) => ROWS.find((r) => r.id === id) as ProfileRow;

function actions(): ProfileActions {
  return {
    onOpen: vi.fn(),
    onEdit: vi.fn(),
    onMove: vi.fn(),
    onExport: vi.fn(),
    onDelete: vi.fn(),
    onTransfer: vi.fn(),
  };
}

function setup(selected: string[] = []) {
  const targets = vi.fn(async (_walletIds: string[]) => BINANCE);
  const service = { targets } as unknown as TransfersService;
  const selection = createSelectionStore();
  selection.getState().setAll(selected);
  const acts = actions();
  const wrapper = (props: { children: ReactNode }) => (
    <ServicesProvider services={{ transfers: service }}>
      <I18nProvider initial="en">{props.children}</I18nProvider>
    </ServicesProvider>
  );
  const hook = renderHook(() => useProfileMenu(selection, ROWS, acts), {
    wrapper,
    reactStrictMode: true,
  });
  return { ...hook, targets, acts };
}

const sub = (entries: MenuEntry[], label: string) =>
  entries.find((e): e is MenuItemData => e !== "separator" && "label" in e && e.label === label);

describe("useProfileMenu: the menu acts on the wallets of the chosen profiles (P06)", () => {
  it("a row alone asks the core about the wallets of that profile", async () => {
    const { result, targets } = setup();
    act(() => result.current.onRowOpen(row("farm014")));
    expect(targets).toHaveBeenLastCalledWith(["farm014:evm", "farm014:solana", "farm014:sui"]);
    await waitFor(() =>
      expect(sub(result.current.row(row("farm014")), "Deposit to exchange")?.items).toHaveLength(1),
    );
  });

  it("a row of a larger selection and the bar ask about the wallets of every selected profile", () => {
    const { result, targets } = setup(["farm014", "farm007", "farm022"]);
    act(() => result.current.onRowOpen(row("farm007")));
    expect(targets).toHaveBeenLastCalledWith(
      expect.arrayContaining(["farm022:bitcoin", "farm007:ton"]),
    );
    expect(targets.mock.lastCall?.[0]).toHaveLength(9);
    act(() => result.current.onBarOpen(true));
    expect(targets.mock.lastCall?.[0]).toHaveLength(9);
  });

  it("profiles without wallets ask nothing and their submenus stay without rows", () => {
    const { result, targets } = setup();
    act(() => result.current.onRowOpen(EMPTY));
    expect(targets).not.toHaveBeenCalled();
    expect(sub(result.current.row(EMPTY), "Deposit to exchange")?.items ?? []).toHaveLength(0);
  });

  it("a chosen exchange opens the transfer for the wallets of the profiles", async () => {
    const { result, acts } = setup(["farm014", "farm022"]);
    act(() => result.current.onBarOpen(true));
    await waitFor(() =>
      expect(sub(result.current.bar, "Deposit to exchange")?.items).toHaveLength(1),
    );
    const binance = sub(result.current.bar, "Deposit to exchange")?.items?.[0];
    act(() =>
      binance && binance !== "separator" && "onSelect" in binance
        ? binance.onSelect?.()
        : undefined,
    );
    expect(acts.onTransfer).toHaveBeenCalledWith(
      { direction: "deposit", exchange: "binance" },
      ["farm014:evm", "farm014:solana", "farm014:sui", "farm022:evm", "farm022:bitcoin"],
      expect.any(Function),
    );
  });
});
