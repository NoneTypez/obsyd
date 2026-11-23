import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SpotService } from "../../../../core/spot-service";
import { parseDevParams } from "../../../../core/stub/dev-params";
import { createStubSpot } from "../../../../core/stub/stub-spot";
import { fakeExchanges, openCard } from "../../testing";

/** The stub spot tab of the reference with every call recorded. */
function spot(): SpotService {
  const service = createStubSpot(parseDevParams(""));
  for (const name of Object.keys(service) as (keyof SpotService)[]) {
    service[name] = vi.fn(service[name]) as never;
  }
  return service;
}

async function opened(service = spot()) {
  openCard({ exchanges: fakeExchanges(), spot: service }, "/exchanges/binance/spot");
  await screen.findByText("PYTH");
  return service;
}

/** The row of an asset: its asset cell reads the monogram (or nothing) and the symbol. */
function rowOf(asset: string): HTMLElement {
  const row = screen
    .getAllByRole("row")
    .find((r) => r.querySelectorAll("td")[1]?.textContent?.endsWith(asset));
  if (!row) throw new Error(`no row of ${asset}`);
  return row;
}

async function orderDialog() {
  fireEvent.click(screen.getByRole("button", { name: "New order" }));
  return screen.findByRole("dialog", { name: "Spot order" });
}

describe("the spot tab of an exchange card (E07)", () => {
  it("lists the assets of every account, the largest value first, and searches them", async () => {
    await opened();
    expect(screen.getByRole("tab", { name: "Spot" })).toHaveAttribute("aria-selected", "true");
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0] as HTMLElement).getByText("ETH")).toBeInTheDocument();
    expect(within(rowOf("ARB")).getByText("4,120.20")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search assets" }), {
      target: { value: "ar" },
    });
    expect(screen.queryByText("PYTH")).toBeNull();
  });

  it("keeps the amount when the type changes and enables the price in place (criterion 1)", async () => {
    await opened();
    const dialog = await orderDialog();
    const amount = within(dialog).getByLabelText("Amount");
    const price = within(dialog).getByLabelText("Price");
    fireEvent.change(amount, { target: { value: "1000" } });
    expect(price).toBeDisabled();
    expect(price).toHaveValue("Market");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Limit" }));
    expect(amount).toHaveValue("1000");
    expect(price).toBeEnabled();
    fireEvent.change(price, { target: { value: "0.83" } });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Market" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Limit" }));
    expect(amount).toHaveValue("1000");
    expect(price).toHaveValue("0.83");
  });

  it("places an order the account covers and says how it went", async () => {
    const service = await opened();
    const dialog = await orderDialog();
    fireEvent.change(within(dialog).getByLabelText("Amount"), { target: { value: "1000" } });
    const place = within(dialog).getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled());
    expect(within(dialog).getByText("$820.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$0.82")).toBeInTheDocument();
    fireEvent.click(place);
    expect(await screen.findByRole("dialog", { name: "Order filled" })).toBeInTheDocument();
    expect(service.place).toHaveBeenCalledWith(
      expect.objectContaining({
        base: "ARB",
        side: "sell",
        kind: "market",
        amount: "1000",
        price: null,
      }),
    );
  });

  it("refuses an order above what the account has, under the amount", async () => {
    await opened();
    fireEvent.keyDown(within(rowOf("ARB")).getByRole("button", { name: "More actions" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sell…" }));
    const dialog = await screen.findByRole("dialog", { name: "Spot order" });
    fireEvent.change(within(dialog).getByLabelText("Amount"), { target: { value: "5000" } });
    expect(
      await within(dialog).findByText(/Not enough on this account: 4,120.2 ARB/),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Place order" })).toBeDisabled();
  });

  it("sells the selected assets after the number of orders is typed", async () => {
    const service = await opened();
    fireEvent.click(within(rowOf("ARB")).getByRole("checkbox"));
    fireEvent.click(within(rowOf("OP")).getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Sell selected" }));
    const dialog = await screen.findByRole("dialog", { name: "Sell selected tokens" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Preview" }));
    // (4,120.2 × $0.82 − 0.1 %) + (1,840 × $1.95 − 0.1 %)
    expect(await screen.findByText("2 orders, about $6,959.59 after fees.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sell" }));
    const confirm = await screen.findByRole("dialog", { name: "Confirm the sale" });
    const go = within(confirm).getByRole("button", { name: "Sell now" });
    fireEvent.change(within(confirm).getByLabelText("Type the number of orders to confirm"), {
      target: { value: "3" },
    });
    expect(go).toBeDisabled();
    fireEvent.change(within(confirm).getByLabelText("Type the number of orders to confirm"), {
      target: { value: "2" },
    });
    fireEvent.click(go);
    expect(await screen.findByRole("dialog", { name: "Sale finished" })).toBeInTheDocument();
    expect(screen.getByText("All orders were filled.")).toBeInTheDocument();
    expect(service.sell).toHaveBeenCalledWith(
      {
        exchange: "binance",
        items: [
          { asset: "ARB", mode: "all", quantity: null },
          { asset: "OP", mode: "all", quantity: null },
        ],
      },
      2,
    );
  });
});
