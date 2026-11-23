import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoAccounts } from "../../../core/stub/exchange-accounts-demo";
import { demoExchanges } from "../../../core/stub/exchanges-demo";
import { fakeExchanges, fakeTransfers, openCard } from "../testing";

const rowOf = (label: string) => screen.getByText(label).closest("tr") as HTMLElement;

async function opened(path = "/exchanges/binance", service = fakeExchanges()) {
  const view = openCard({ exchanges: service }, path);
  await screen.findByText("Farm 014 deposit");
  return { service, ...view };
}

describe("the exchange card (E03)", () => {
  it("sums up the exchange and lists its accounts, the main one marked", async () => {
    const { service } = await opened();
    expect(service.card).toHaveBeenCalledWith("binance");
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("$62,400")).toBeInTheDocument();
    expect(screen.getByText("41 of 112")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    const main = within(rowOf("Main account"));
    expect(main.getByText("Main")).toBeInTheDocument();
    expect(main.getByText("48210937")).toBeInTheDocument();
    expect(main.getByText("Withdrawal")).toBeInTheDocument();
    expect(within(rowOf("Farm 022 deposit")).getByText("Subaccount")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Accounts" })).toHaveAttribute("aria-selected", "true");
    for (const name of ["Export CSV", "Withdraw to wallet", "Deposit to exchange"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("finds accounts by label or UID", async () => {
    await opened();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search accounts" }), {
      target: { value: "48219875" },
    });
    expect(screen.getByText("Farm 014 deposit")).toBeInTheDocument();
    expect(screen.queryByText("Farm 022 deposit")).toBeNull();
  });

  it("shows «—» for what the core does not know yet and the hint of a lone main account", async () => {
    const rows = demoExchanges().map((row) => ({ ...row, usd: null, updatedAt: null }));
    const service = fakeExchanges(rows);
    const main = { ...demoAccounts("normal")[0], id: "m", uid: null, usd: null } as const;
    service.card.mockResolvedValue([main]);
    openCard({ exchanges: service });
    expect(await screen.findByText("No subaccounts")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });

  it("keeps the summary while the accounts fail, and reads again on «Retry»", async () => {
    const service = fakeExchanges();
    service.card.mockRejectedValueOnce("Refused");
    openCard({ exchanges: service });
    expect(await screen.findByText("The accounts could not be loaded.")).toBeInTheDocument();
    expect(screen.getByText("$62,400")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Farm 014 deposit")).toBeInTheDocument();
  });

  it("tells that OKX is not responding and needs a passphrase", async () => {
    await opened("/exchanges/okx");
    expect(screen.getByText(/OKX is not responding/)).toBeInTheDocument();
    expect(screen.getByText("Not responding")).toBeInTheDocument();
    expect(
      screen.getByText("This exchange needs a passphrase together with the key."),
    ).toBeInTheDocument();
  });

  it("shows the rights of a key, withdrawal with its warning", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Show key rights of Main account" }));
    const dialog = await screen.findByRole("dialog", { name: "Rights of Main account" });
    expect(within(dialog).getAllByText("Allowed")).toHaveLength(3);
    expect(within(dialog).getByText(/This key can withdraw funds/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("removes a sub-account after the question and reads the card again", async () => {
    const { service } = await opened();
    fireEvent.keyDown(
      within(rowOf("Farm 014 deposit")).getByRole("button", { name: "More actions" }),
      {
        key: "Enter",
      },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove account" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Farm 014 deposit?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove account" }));
    await waitFor(() => expect(service.forget).toHaveBeenCalledWith("a1"));
    await waitFor(() => expect(service.card).toHaveBeenCalledTimes(2));
  });

  it("offers to disconnect the exchange when the main account is removed", async () => {
    const { service, router } = await opened();
    fireEvent.keyDown(within(rowOf("Main account")).getByRole("button", { name: "More actions" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove account" }));
    const dialog = await screen.findByRole("dialog", { name: /Disconnect Binance/ });
    fireEvent.click(within(dialog).getByRole("button", { name: /Disconnect/ }));
    await waitFor(() => expect(service.disconnect).toHaveBeenCalledWith("binance"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges"));
  });

  it("goes back to the list when the exchange has no account", async () => {
    const service = fakeExchanges();
    service.card.mockRejectedValue("UnknownAccount");
    const { router } = openCard({ exchanges: service }, "/exchanges/bingx");
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges"));
  });
});

describe("transfers from the card (E06)", () => {
  async function withTransfers(path = "/exchanges/binance") {
    const transfers = fakeTransfers();
    openCard({ exchanges: fakeExchanges(), transfers }, path);
    await screen.findByRole("button", { name: "Deposit to exchange" });
    return transfers;
  }

  it("«Deposit to exchange» opens the transfer of every wallet with its own address here", async () => {
    const transfers = await withTransfers();
    fireEvent.click(screen.getByRole("button", { name: "Deposit to exchange" }));
    expect(await screen.findByRole("dialog", { name: "Deposit to Binance" })).toBeInTheDocument();
    expect(transfers.options).toHaveBeenCalledWith({
      direction: "deposit",
      exchange: "binance",
      walletIds: null,
      accountId: null,
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("«Withdraw to wallet» opens the withdrawal from this exchange", async () => {
    const transfers = await withTransfers();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw to wallet" }));
    expect(
      await screen.findByRole("dialog", { name: "Withdraw from Binance" }),
    ).toBeInTheDocument();
    expect(transfers.options.mock.calls[0]?.[0]).toMatchObject({ direction: "withdraw" });
  });

  it("an exchange without withdrawals in the core has the button off", async () => {
    await withTransfers("/exchanges/htx");
    expect(screen.getByRole("button", { name: "Withdraw to wallet" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Deposit to exchange" })).toBeEnabled();
  });
});
