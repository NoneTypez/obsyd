import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoAccounts } from "../../../core/stub/exchange-accounts-demo";
import { fakeExchanges, openCard } from "../testing";

const rowOf = (asset: string) => screen.getByText(asset).closest("tr") as HTMLElement;

async function opened(service = fakeExchanges()) {
  const view = openCard({ exchanges: service }, "/exchanges/binance/balances");
  await screen.findByText("PYTH");
  return { service, ...view };
}

describe("the balances tab of an exchange card (E04)", () => {
  it("shows the assets of the main account, the largest value first", async () => {
    const { service } = await opened();
    expect(screen.getByRole("tab", { name: "Balances" })).toHaveAttribute("aria-selected", "true");
    expect(service.balances).toHaveBeenCalledWith(demoAccounts("normal")[0]?.id);
    expect(screen.getByRole("button", { name: "Account" })).toHaveTextContent("Main account");
    const eth = within(rowOf("ETH"));
    for (const text of ["3.20", "0.50", "$3,412.80", "$12,627"]) {
      expect(eth.getByText(text)).toBeInTheDocument();
    }
    const assets = screen.getAllByRole("row").slice(1, 4);
    expect(assets.map((row) => row.textContent?.match(/[A-Z]{2,}/)?.[0])).toEqual([
      "ETH",
      "SOL",
      "BTC",
    ]);
  });

  it("finds an asset by its symbol", async () => {
    await opened();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search assets" }), {
      target: { value: "us" },
    });
    expect(screen.getByText("USDC")).toBeInTheDocument();
    expect(screen.queryByText("ETH")).toBeNull();
  });

  it("reads another account when it is chosen", async () => {
    const { service } = await opened();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Account" }), { button: 0 });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Farm 014 deposit" }));
    await waitFor(() => expect(service.balances).toHaveBeenLastCalledWith("a1"));
  });

  it("refreshes the exchange, then reads the summary and the balances again", async () => {
    const { service } = await opened();
    const reads = service.balances.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Refresh balances" }));
    await waitFor(() => expect(service.balances.mock.calls.length).toBe(reads + 1));
    expect(service.refresh).toHaveBeenCalledWith("binance");
    expect(service.list.mock.calls.length).toBeGreaterThan(1);
  });

  it("tells a failure with «Retry» and an empty account", async () => {
    const service = fakeExchanges();
    service.balances.mockRejectedValueOnce("Refused");
    openCard({ exchanges: service }, "/exchanges/binance/balances");
    expect(await screen.findByText("The balances could not be loaded.")).toBeInTheDocument();
    service.balances.mockResolvedValueOnce({ rows: [], updatedAt: null });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Nothing on this account.")).toBeInTheDocument();
  });

  it("switches between the accounts and the balances by the route", async () => {
    await opened();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Accounts" }), { button: 0 });
    expect(await screen.findByText("Farm 014 deposit")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Balances" }), { button: 0 });
    expect(await screen.findByText("PYTH")).toBeInTheDocument();
  });
});
