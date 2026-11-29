import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExchangeRow } from "../../../core/exchanges-service";
import { fakeExchanges, GOOD, openCard } from "../testing";

const ACME = { exchange: "adapter:acme-ex", name: "Acme", enabled: true };
const OWN_ROW: ExchangeRow = {
  exchange: "adapter:acme-ex",
  accounts: 1,
  withAddress: 0,
  status: "ok",
  usd: null,
  updatedAt: null,
};
const PATH = "/exchanges/adapter:acme-ex";

function service() {
  return fakeExchanges([OWN_ROW], () => Promise.resolve(GOOD), [ACME]);
}

describe("the card of an own exchange (E09b)", () => {
  it("has accounts and balances only: no deposit addresses, spot, transfers or subaccounts", async () => {
    const exchanges = service();
    openCard({ exchanges }, PATH);
    await screen.findByText("Farm 014 deposit");
    expect(exchanges.card).toHaveBeenCalledWith("adapter:acme-ex");
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Accounts", "Balances"]);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeInTheDocument();
    for (const name of ["Withdraw to wallet", "Deposit to exchange", "Add subaccount keys"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    const row = screen.getByText("Farm 014 deposit").closest("tr") as HTMLElement;
    fireEvent.keyDown(within(row).getByRole("button", { name: "More actions" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Change keys" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Deposit addresses" })).toBeNull();
  });

  it("shows the balances of an account", async () => {
    const exchanges = service();
    openCard({ exchanges }, `${PATH}/balances`);
    await waitFor(() => expect(exchanges.balances).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Balances" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the accounts for a tab an own exchange does not have", async () => {
    openCard({ exchanges: service() }, `${PATH}/spot`);
    await screen.findByText("Farm 014 deposit");
    expect(screen.getByRole("tab", { name: "Accounts" })).toHaveAttribute("aria-selected", "true");
  });

  it("goes back to the list for an own exchange the core does not know", async () => {
    const { router } = openCard({ exchanges: service() }, "/exchanges/adapter:nobody");
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges"));
  });
});
