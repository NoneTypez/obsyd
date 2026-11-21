import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
