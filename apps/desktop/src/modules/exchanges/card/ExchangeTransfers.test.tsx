import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeExchanges, fakeTransfers, openCard } from "../testing";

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
