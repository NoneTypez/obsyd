import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DepositsService } from "../../../../core/deposits-service";
import { parseDevParams } from "../../../../core/stub/dev-params";
import { createStubDeposits } from "../../../../core/stub/stub-deposits";
import { fakeExchanges, fakeTransfers, openCard } from "../../testing";

/** The stub deposits of the reference (any exchange of it) with every call recorded. */
function deposits(search = ""): DepositsService {
  const service = createStubDeposits(parseDevParams(search));
  for (const name of Object.keys(service) as (keyof DepositsService)[]) {
    service[name] = vi.fn(service[name]) as never;
  }
  return service;
}

async function opened(service = deposits(), exchange = "binance") {
  openCard({ exchanges: fakeExchanges(), deposits: service }, `/exchanges/${exchange}/addresses`);
  await screen.findByText("Farm 014 · EVM");
  return service;
}

const rowOf = (wallet: string) => screen.getByText(wallet).closest("tr") as HTMLElement;

describe("the deposit addresses tab of an exchange card (E05)", () => {
  it("lists every bound wallet and those without an address apart", async () => {
    await opened();
    expect(screen.getByRole("tab", { name: "Deposit addresses" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(rowOf("Farm 031 · TON")).getByText("5092841")).toBeInTheDocument();
    expect(within(rowOf("Farm 043 · EVM")).getByText("No address")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Without address" }));
    expect(screen.queryByText("Farm 014 · EVM")).toBeNull();
    expect(screen.getByText("Pool 0413")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search wallets" }), {
      target: { value: "0412" },
    });
    expect(screen.queryByText("Pool 0413")).toBeNull();
  });

  it("lists the wallets that will be skipped and never offers a shared address", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "5 wallets without address" }));
    const drawer = await screen.findByRole("dialog", { name: "Wallets without an address" });
    expect(within(drawer).getByText("5 wallets will be skipped")).toBeInTheDocument();
    expect(within(drawer).getAllByRole("button", { name: "Set address" })).toHaveLength(5);
  });

  it("refuses an address bound to another wallet and names it under the field", async () => {
    const service = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Set address" }));
    const dialog = await screen.findByRole("dialog", { name: "Deposit address of a wallet" });
    fireEvent.change(within(dialog).getByLabelText("Deposit address"), {
      target: { value: "0x9a03…f5c8" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/already bound to Farm 007 · EVM/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    expect(service.set).toHaveBeenCalledWith(
      "binance",
      expect.objectContaining({ address: "0x9a03…f5c8" }),
    );
  });

  it("clears the selected addresses and keeps the wallets bound", async () => {
    const service = await opened();
    fireEvent.click(within(rowOf("Farm 014 · EVM")).getByRole("checkbox"));
    fireEvent.click(within(rowOf("Farm 040 · EVM")).getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Clear addresses" }));
    const dialog = await screen.findByRole("dialog", { name: "Clear the address of 1 wallet?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear addresses" }));
    await waitFor(() => expect(service.clear).toHaveBeenCalledWith("binance", ["d0"]));
    await waitFor(() =>
      expect(within(rowOf("Farm 014 · EVM")).getByText("No address")).toBeInTheDocument(),
    );
  });

  it("deposits from the wallets of the selected rows", async () => {
    const transfers = fakeTransfers();
    const exchanges = fakeExchanges();
    openCard({ exchanges, deposits: deposits(), transfers }, "/exchanges/binance/addresses");
    await screen.findByText("Farm 014 · EVM");
    fireEvent.click(within(rowOf("Farm 014 · EVM")).getByRole("checkbox"));
    fireEvent.click(within(rowOf("Farm 031 · TON")).getByRole("checkbox"));
    // The head of the card has a button of the same name; this is the one of the selection bar.
    const bar = screen.getByRole("toolbar", { name: "Selection actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Deposit to exchange" }));
    expect(await screen.findByRole("dialog", { name: "Deposit to Binance" })).toBeInTheDocument();
    const scope = transfers.options.mock.calls[0]?.[0];
    expect(scope).toMatchObject({ direction: "deposit", exchange: "binance" });
    expect(scope?.walletIds).toHaveLength(2);
  });

  it("imports a CSV file the core reads and reports refused rows by line", async () => {
    const service = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Import CSV" }));
    const dialog = await screen.findByRole("dialog", { name: "Import deposit addresses" });
    expect(within(dialog).getByRole("button", { name: "Import" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Import" }));
    const report = await screen.findByRole("dialog", { name: "Import report" });
    expect(within(report).getByText("Accepted: 41")).toBeInTheDocument();
    expect(within(report).getByText("Address already bound to another wallet")).toBeInTheDocument();
    expect(service.importFile).toHaveBeenCalledWith("binance");
  });

  it("pulls through the API and tells an exchange without the read", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Pull via API" }));
    expect(await screen.findByText("Some addresses were found")).toBeInTheDocument();
    expect(
      screen.getByText("22 addresses added. 9 wallets are still without an address."),
    ).toBeInTheDocument();
  });

  it("offers a CSV file where the exchange gives no address", async () => {
    await opened(deposits(), "kucoin");
    fireEvent.click(screen.getByRole("button", { name: "Pull via API" }));
    expect(await screen.findByText("This exchange does not return addresses")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Import CSV" }));
    expect(
      await screen.findByRole("dialog", { name: "Import deposit addresses" }),
    ).toBeInTheDocument();
  });
});
