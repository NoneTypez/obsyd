import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  usd: null,
  updatedAt: null,
};

afterEach(() => vi.restoreAllMocks());

describe("the wallets screen (W01)", () => {
  it("lists every wallet, the most valuable first", async () => {
    openWallets({ wallets: fakeWallets(DEMO) });
    expect(await screen.findByText("Farm 014 · EVM")).toBeInTheDocument();
    expect(order()).toHaveLength(14);
    expect(order().slice(0, 3)).toEqual(["w0", "w1", "w2"]);
    expect(header("Value")).toHaveAttribute("aria-sort", "descending");
    const first = screen.getByText("Farm 014 · EVM").closest("tr") as HTMLElement;
    for (const text of ["EVM", "0x7a3e…f21c", "Farm 014", "$14,280", "21:42"]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    const pool = screen.getByText("Pool 0412").closest("tr") as HTMLElement;
    expect(within(pool).getByText("Pool")).toBeInTheDocument();
  });

  it("shows a dash where a wallet has no label, no value or no data yet", async () => {
    openWallets({ wallets: fakeWallets([fresh]) });
    const row = (await screen.findByText("0xCD2a…D826")).closest("tr") as HTMLElement;
    expect(within(row).getAllByText("—")).toHaveLength(3);
  });

  it("copies the whole address", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    openWallets({ wallets: fakeWallets([fresh]) });
    await screen.findByText("0xCD2a…D826");
    fireEvent.click(button("Copy address"));
    expect(writeText).toHaveBeenCalledWith(fresh.address);
  });

  it("draws placeholder rows while the list loads", () => {
    const list = () => new Promise<never>(() => undefined);
    openWallets({ wallets: { list, refresh: vi.fn(), panel: vi.fn(), refreshWallet: vi.fn() } });
    expect(document.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).toBeNull();
    expect(
      screen.getByRole("searchbox", { name: "Search by label or address" }),
    ).toBeInTheDocument();
  });

  it("says when the list could not be read, and reads again on Retry", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.list.mockImplementationOnce(() => Promise.reject("Storage"));
    openWallets({ wallets });
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load wallets");
    fireEvent.click(button("Retry"));
    expect(await screen.findByText("Farm 014 · EVM")).toBeInTheDocument();
  });

  it("offers to generate or import when there are no wallets", async () => {
    openWallets({ wallets: fakeWallets([]) });
    expect(await screen.findByText("No wallets yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Generate wallets" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Import from .txt" })).toHaveLength(2);
  });

  it("filters the pool and the wallets in profiles", async () => {
    openWallets({ wallets: fakeWallets(DEMO) });
    await screen.findByText("Farm 014 · EVM");
    fireEvent.click(button("Pool"));
    expect(button("Pool")).toHaveAttribute("aria-pressed", "true");
    expect(order()).toEqual(["w8", "w9", "w10", "w12", "w11", "w13"]);
    fireEvent.click(button("In profiles"));
    expect(order()).toHaveLength(8);
  });

  it("says the pool is empty when no wallet is free", async () => {
    openWallets({ wallets: fakeWallets(DEMO.filter((w) => w.profile !== null)) });
    await screen.findByText("Farm 014 · EVM");
    fireEvent.click(button("Pool"));
    expect(screen.getByText("The pool is empty.")).toBeInTheDocument();
  });

  it("searches the label and the address", async () => {
    openWallets({ wallets: fakeWallets(DEMO) });
    await screen.findByText("Farm 014 · EVM");
    const search = screen.getByRole("searchbox", { name: "Search by label or address" });
    fireEvent.change(search, { target: { value: "cold" } });
    expect(order()).toEqual(["w2"]);
    fireEvent.change(search, { target: { value: "0X7A3E" } });
    expect(order()).toEqual(["w0"]);
  });
});
