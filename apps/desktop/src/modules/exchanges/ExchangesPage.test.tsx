import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeExchanges, openExchanges } from "./testing";

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

describe("the exchanges screen (E02)", () => {
  it("lists the eight exchanges with status, accounts, coverage, balance and time", async () => {
    openExchanges({ exchanges: fakeExchanges() });
    await screen.findByText("Binance");
    const binance = rowOf("Binance");
    for (const text of ["Connected", "7", "41 of 112", "$62,400"]) {
      expect(within(binance).getByText(text)).toBeInTheDocument();
    }
    expect(within(binance).getByRole("button", { name: "More actions" })).toBeInTheDocument();
    expect(within(rowOf("OKX")).getByText("Not responding")).toBeInTheDocument();
    const bingx = rowOf("BingX");
    expect(within(bingx).getByText("Not connected")).toBeInTheDocument();
    expect(within(bingx).getByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(within(bingx).getAllByText("—")).toHaveLength(3);
    expect(
      screen.getByText("Own exchange: add an adapter in Plugins → Exchange adapters"),
    ).toBeInTheDocument();
  });

  it("shows a dash for a balance the core has not read yet", async () => {
    const fresh = {
      exchange: "okx",
      accounts: 1,
      withAddress: 0,
      status: "ok" as const,
      usd: null,
      updatedAt: null,
    };
    openExchanges({ exchanges: fakeExchanges([fresh]) });
    await screen.findByText("OKX");
    const row = rowOf("OKX");
    expect(within(row).getByText("Connected")).toBeInTheDocument();
    expect(within(row).getByText("0 of 112")).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
  });

  it("offers every exchange when none is connected", async () => {
    const service = fakeExchanges([]);
    openExchanges({ exchanges: service });
    expect(await screen.findByText("No exchange connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "HTX" }));
    expect(await screen.findByRole("dialog", { name: "Connect HTX" })).toBeInTheDocument();
  });

  it("says when the list cannot be read and reads it again on «Retry»", async () => {
    const service = fakeExchanges();
    service.list.mockRejectedValueOnce("Refused");
    openExchanges({ exchanges: service });
    expect(await screen.findByText("Could not load exchanges")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Binance")).toBeInTheDocument();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it("opens the card of an exchange from its name, «Open» and «Change keys» (E03)", async () => {
    const { router } = openExchanges({ exchanges: fakeExchanges() });
    fireEvent.click(await screen.findByRole("button", { name: "Bybit" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges/bybit"));
    await router.navigate("/exchanges");
    const binance = (await screen.findByRole("button", { name: "Binance" })).closest(
      "tr",
    ) as HTMLElement;
    fireEvent.keyDown(within(binance).getByRole("button", { name: "More actions" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Change keys" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges/binance"));
    expect(router.state.location.state).toEqual({ edit: "main" });
  });

  it("refreshes every exchange from the head and one from its menu, then reads the list (E04)", async () => {
    const service = fakeExchanges();
    openExchanges({ exchanges: service });
    await screen.findByText("Binance");
    fireEvent.click(screen.getByRole("button", { name: "Refresh balances" }));
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(2));
    expect(service.refresh).toHaveBeenCalledWith(null);
    fireEvent.keyDown(within(rowOf("Gate")).getByRole("button", { name: "More actions" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Refresh balances" }));
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(3));
    expect(service.refresh).toHaveBeenLastCalledWith("gate");
  });
});
