import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../testing";

const DEMO = demoWallets("normal");
const panel = () => screen.getByRole("dialog", { name: "Farm 014 · EVM" });
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

async function open(wallets = fakeWallets(DEMO)) {
  openWallets({ wallets });
  fireEvent.click(await screen.findByRole("button", { name: "Farm 014 · EVM" }));
  return wallets;
}

describe("the wallet panel (W02)", () => {
  it("opens from the label with the wallet's value, profile and tokens by value", async () => {
    const wallets = await open();
    expect(wallets.panel).toHaveBeenCalledWith("w0");
    expect(within(panel()).getByText("$14,280")).toBeInTheDocument();
    expect(within(panel()).getByText("0x7a3e…f21c")).toBeInTheDocument();
    // Each table is named by its tab (Z02: a table needs a name to be told apart).
    const tokens = await within(panel()).findByRole("table", { name: "Tokens" });
    expect(rowsOf(tokens)).toEqual([
      "ETH312.45$3,412.80$10,660",
      "USDC4,120$1.00$4,120",
      "ARARB1,980.20$0.82$1,624",
      "OPOP420$1.95$819",
    ]);
  });

  it("shows the history newest first: direction, asset, amount, fee and status", async () => {
    await open();
    fireEvent.mouseDown(within(panel()).getByRole("tab", { name: "History" }));
    const history = await within(panel()).findByRole("table", { name: "History" });
    const rows = rowsOf(history);
    expect(rows[0]).toMatch(/SentETH0\.400\.0004Confirmed$/);
    expect(rows[1]).toMatch(/ReceivedUSDC2500Confirmed$/);
    expect(rows[3]).toMatch(/SentARB1200\.0002Failed$/);
  });

  it("closes on Escape and gives the focus back to the label of the row", async () => {
    await open();
    await within(panel()).findByRole("table");
    fireEvent.keyDown(panel(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: "Farm 014 · EVM" })).toHaveFocus();
  });

  it("offers Retry when the wallet cannot be read, and reads it again", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.panel.mockRejectedValueOnce("Storage");
    await open(wallets);
    const alert = await within(panel()).findByRole("alert");
    expect(alert).toHaveTextContent("Could not load this wallet. Try again.");
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await within(panel()).findByRole("table")).toBeInTheDocument();
    expect(wallets.panel).toHaveBeenCalledTimes(2);
  });

  it("says so when the wallet has no history yet", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.panel.mockResolvedValue({ tokens: [], history: [], hidden: [] });
    await open(wallets);
    fireEvent.mouseDown(within(panel()).getByRole("tab", { name: "History" }));
    expect(await within(panel()).findByText("No transactions yet.")).toBeInTheDocument();
  });

  it("refreshes this wallet, then reads its panel and the list again", async () => {
    const wallets = await open();
    await within(panel()).findByRole("table");
    fireEvent.click(within(panel()).getByRole("button", { name: "Refresh balances" }));
    await waitFor(() => expect(wallets.panel).toHaveBeenCalledTimes(2));
    expect(wallets.refreshWallet).toHaveBeenCalledWith("w0");
    expect(wallets.list).toHaveBeenCalledTimes(2);
  });

  it("names the network of each row once the wallet holds assets on several", async () => {
    const wallets = fakeWallets(DEMO);
    const token = (network: string, networkName: string) => ({
      network,
      networkName,
      asset: "ETH",
      amount: { raw: "1", decimals: 0 },
      price: null,
      usd: null,
    });
    wallets.panel.mockResolvedValue({
      tokens: [token("evm:1", "Ethereum"), token("evm:42161", "Arbitrum")],
      history: [],
      hidden: [],
    });
    await open(wallets);
    expect(await within(panel()).findByText("ETH · Arbitrum")).toBeInTheDocument();
    expect(within(panel()).getByText("ETH · Ethereum")).toBeInTheDocument();
  });
});

describe("the wallet panel in a reference state (W02)", () => {
  it("opens on the first wallet at the asked tab and focuses no control for the still shot", async () => {
    const dev = {
      screen: "wallets",
      state: "normal",
      overlay: "wallet-panel",
      lang: "en" as const,
    };
    const wallets = {
      owner: "all" as const,
      selected: [],
      panel: { walletId: "w0", tab: "history" as const },
    };
    openWallets({ wallets: fakeWallets(DEMO), dev: { ...dev, extra: {}, wallets } });
    const history = await within(await screen.findByRole("dialog")).findByRole("table");
    expect(within(history).getAllByRole("row")).toHaveLength(7);
    const controls = within(screen.getByRole("dialog")).getAllByRole("button");
    expect(controls).not.toContain(document.activeElement);
  });
});
