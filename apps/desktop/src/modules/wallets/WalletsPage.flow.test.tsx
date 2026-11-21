import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubEvm } from "../../core/stub/stub-evm";
import { walletsPreset } from "../../core/stub/stub-wallets";
import { demoWallets } from "../../core/stub/wallets-demo";
import type { WalletRow } from "../../core/wallets-service";
import { order } from "../../ui/table/Table.testing";
import { fakeWallets, openWallets } from "./testing";

const DEMO = demoWallets("normal");
const button = (name: string) => screen.getByRole("button", { name });
const header = (name: string) => screen.getByRole("columnheader", { name });

const fresh: WalletRow = {
  id: "n1",
  chain: "evm",
  address: "0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826",
  label: "",
  profile: null,
  profileId: null,
  usd: null,
  updatedAt: null,
};

describe("the wallets screen: refresh, reference states, Russian (W01)", () => {
  it("refreshes the balances, then reads the list again", async () => {
    const wallets = fakeWallets([fresh], [{ ...fresh, usd: { raw: "0", decimals: 0 } }]);
    openWallets({ wallets });
    await screen.findByText("0xCD2a…D826");
    fireEvent.click(button("Refresh balances"));
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
    expect(wallets.refresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("$0")).toBeInTheDocument();
  });

  it("is busy while the refresh runs", async () => {
    const wallets = fakeWallets([fresh]);
    wallets.refresh.mockImplementation(() => new Promise(() => undefined));
    openWallets({ wallets });
    await screen.findByText("0xCD2a…D826");
    fireEvent.click(button("Refresh balances"));
    expect(button("Refresh balances")).toHaveAttribute("aria-busy", "true");
    expect(button("Refresh balances")).toBeDisabled();
  });

  it("is busy while the core refreshes on its own and reads the list when it ends (D02)", async () => {
    const wallets = fakeWallets([fresh], [{ ...fresh, usd: { raw: "0", decimals: 0 } }]);
    openWallets({ wallets });
    await screen.findByText("0xCD2a…D826");
    act(() => wallets.refreshing(true));
    expect(button("Refresh balances")).toHaveAttribute("aria-busy", "true");
    act(() => wallets.refreshing(false));
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
    expect(button("Refresh balances")).not.toHaveAttribute("aria-busy");
    expect(await screen.findByText("$0")).toBeInTheDocument();
    expect(wallets.refresh).not.toHaveBeenCalled();
  });

  it("opens as the reference state asks: the pool, three rows selected", async () => {
    const dev = {
      screen: "wallets",
      state: "pool",
      overlay: undefined,
      lang: "en" as const,
      extra: {},
    };
    const wallets = { owner: "pool" as const, selected: ["w8", "w9", "w10"] };
    openWallets({ wallets: fakeWallets(DEMO), dev: { ...dev, wallets } });
    await screen.findByText("Pool 0412");
    expect(button("Pool")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("toolbar", { name: "Selection actions" })).toHaveTextContent(
      "3 selected",
    );
  });

  it("sorts by the column the reference state names", async () => {
    const dev = {
      screen: "wallets",
      state: "normal",
      overlay: undefined,
      lang: "en" as const,
      extra: {},
    };
    const wallets = { owner: "all" as const, selected: [], sort: { id: "label", desc: false } };
    openWallets({ wallets: fakeWallets(DEMO), dev: { ...dev, wallets } });
    await screen.findByText("Pool 0412");
    expect(header("Label")).toHaveAttribute("aria-sort", "ascending");
    expect(order()[0]).toBe("w2");
  });

  it("speaks Russian", async () => {
    openWallets({ wallets: fakeWallets(DEMO) }, "ru");
    expect(await screen.findByText("Farm 014 · EVM")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Обновить балансы" })).toBeInTheDocument();
    expect(screen.getByText("14 280 $")).toBeInTheDocument();
  });

  it("opens «Add EVM network» from the toolbar and closes it with Cancel (W06)", async () => {
    openWallets({ wallets: fakeWallets(DEMO), evm: createStubEvm() });
    await screen.findByText("Farm 014 · EVM");
    fireEvent.click(button("Add EVM network"));
    const dialog = await screen.findByRole("dialog", { name: "Add EVM network" });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens the reference state of the network dialog with its result (W06)", async () => {
    const selection = {
      screen: "wallets",
      state: "normal",
      overlay: "evm-add-ok",
      lang: "en" as const,
      extra: {},
    };
    const dev = { ...selection, wallets: walletsPreset(selection) };
    openWallets({ wallets: fakeWallets(DEMO), evm: createStubEvm(), dev });
    expect(await screen.findByText("Connected. The chain ID matches.")).toBeInTheDocument();
    expect(screen.getByLabelText("Network name")).toHaveValue("Arbitrum One");
  });
});
