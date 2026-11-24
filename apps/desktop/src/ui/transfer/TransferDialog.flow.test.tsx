import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TransferScope } from "../../core/transfers-service";
import { DEPOSIT, next, open } from "./transfer.testing";

const amount = () => screen.getByLabelText("Amount");

describe("TransferDialog (EX-08, EX-09): what a transfer acts on and how its amount is understood", () => {
  it("a deposit from the card: every wallet to its own address, an exchange and a token to choose", async () => {
    const { service } = open({}, {});
    const dialog = await screen.findByRole("dialog", { name: "Deposit to Binance" });
    expect(within(dialog).getByText("7 wallets")).toBeInTheDocument();
    expect(within(dialog).getByText("Own deposit address on Binance")).toBeInTheDocument();
    expect(screen.getByLabelText("Exchange")).toHaveTextContent("Binance");
    expect(screen.getByLabelText("Token")).toHaveTextContent("ETH");
    expect(screen.queryByLabelText("From account")).toBeNull();
    expect(amount()).toHaveAttribute("placeholder", "0.5, 25% or 0.002 - 0.15");
    expect(within(dialog).getByText(/^An amount, a percent of the balance/)).toBeInTheDocument();
    expect(next()).toBeDisabled();
    expect(service.options).toHaveBeenCalledWith({
      direction: "deposit",
      exchange: "binance",
      walletIds: null,
      accountId: null,
    } satisfies TransferScope);
    expect(service.plan).not.toHaveBeenCalled();
  });

  it("a withdrawal: recipients, the paying account and what it has of the token", async () => {
    open({ direction: "withdraw" }, {});
    const dialog = await screen.findByRole("dialog", { name: "Withdraw from Binance" });
    expect(within(dialog).getByText("Recipients")).toBeInTheDocument();
    expect(within(dialog).getByText("Own address of each wallet")).toBeInTheDocument();
    expect(screen.getByLabelText("From account")).toHaveTextContent("Main account");
    expect(screen.getByLabelText("Token")).toHaveTextContent("USDC");
    expect(within(dialog).getByText("705.6 USDC available")).toBeInTheDocument();
  });

  it("one chosen wallet is named", async () => {
    const one = { ...DEPOSIT, wallets: 1, walletLabel: "Farm 014 · EVM" };
    const { service } = open({ walletIds: ["w3"] }, { options: () => one });
    expect(await screen.findByText("Farm 014 · EVM")).toBeInTheDocument();
    expect(service.options.mock.calls[0]?.[0].walletIds).toEqual(["w3"]);
  });

  it("«Review transfers» hands the same transfer to the batch preview (B01)", async () => {
    const onReview = vi.fn();
    open({ walletIds: ["w0", "w3"], onReview }, {});
    await screen.findByRole("dialog", { name: "Deposit to Binance" });
    fireEvent.change(amount(), { target: { value: "0.002 - 0.15" } });
    await waitFor(() => expect(next()).toBeEnabled());
    fireEvent.click(next());
    expect(onReview).toHaveBeenCalledWith({
      direction: "deposit",
      exchange: "binance",
      walletIds: ["w0", "w3"],
      accountId: null,
      token: "ETH@evm:1",
      amount: "0.002 - 0.15",
      roll: 1,
      limits: { maxUsd: "5000", maxOperations: 1000 },
    });
  });
});
