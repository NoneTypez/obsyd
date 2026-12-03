import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStubCore } from "../../core/stub/stub-core";
import { dashboardServices, openDashboard } from "./testing";

const tile = (name: string) => screen.getByRole("region", { name });

describe("the dashboard (B03): balance, chart and top wallets", () => {
  it("shows the total, the change of the period, the chart and its footer", async () => {
    openDashboard(dashboardServices());
    const balance = await screen.findByRole("region", { name: "Total balance" });
    expect(await within(balance).findByText("$184,326")).toBeInTheDocument();
    expect(within(balance).getByText(/\+\$12,476 · \+7\.3%/)).toBeInTheDocument();
    expect(
      within(balance).getByRole("img", { name: /^Value change chart: from \$171,850/ }),
    ).toBeInTheDocument();
    expect(within(balance).getByText("112 wallets")).toBeInTheDocument();
    expect(within(balance).getByText("Updated 21:42")).toBeInTheDocument();
  });

  it("draws no chart without history but keeps the total (criterion 1)", async () => {
    openDashboard(dashboardServices("nohistory"));
    const balance = await screen.findByRole("region", { name: "Total balance" });
    expect(
      await within(balance).findByText(/History builds up with every refresh/),
    ).toBeInTheDocument();
    expect(within(balance).getByText("$184,326")).toBeInTheDocument();
    expect(within(balance).queryByRole("img")).toBeNull();
  });

  it("reads the chart again for another period and another network", async () => {
    const portfolio = createStubCore("?screen=dashboard").portfolio;
    const chart = vi.fn(portfolio?.chart ?? (async () => ({ points: [], latest: null })));
    openDashboard(dashboardServices("normal", { portfolio: { quotes: async () => [], chart } }));
    const balance = await screen.findByRole("region", { name: "Total balance" });
    await waitFor(() => expect(chart).toHaveBeenLastCalledWith(null, "30d"));
    fireEvent.click(within(balance).getByRole("button", { name: "7d" }));
    await waitFor(() => expect(chart).toHaveBeenLastCalledWith(null, "7d"));
    fireEvent.pointerDown(within(balance).getByRole("button", { name: /All networks/ }), {
      button: 0,
    });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "BTC" }));
    await waitFor(() => expect(chart).toHaveBeenLastCalledWith("bitcoin", "7d"));
  });

  it("says why the total is not whole in the popover", async () => {
    openDashboard(dashboardServices());
    const balance = await screen.findByRole("region", { name: "Total balance" });
    fireEvent.click(
      await within(balance).findByRole("button", { name: "How the total is counted" }),
    );
    const info = await screen.findByRole("dialog", { name: "How the total is counted" });
    expect(within(info).getByText(/updated at 21:42/)).toBeInTheDocument();
    expect(within(info).getByText("3 wallets are affected.")).toBeInTheDocument();
  });

  it("shows the error of the series with «Retry», which reads again", async () => {
    const services = dashboardServices("error");
    const chart = vi.fn(services.portfolio?.chart ?? (async () => ({ points: [], latest: null })));
    openDashboard({ ...services, portfolio: { quotes: async () => [], chart } });
    const balance = await screen.findByRole("region", { name: "Total balance" });
    expect(await within(balance).findByText("Could not load this data")).toBeInTheDocument();
    fireEvent.click(within(balance).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(chart).toHaveBeenCalledTimes(2));
  });

  it("lists the top wallets by value and links to all wallets", async () => {
    openDashboard(dashboardServices());
    await screen.findByText("Farm 014");
    const top = tile("Top wallets");
    const rows = within(top).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent(/Farm 014.*\$14,280/);
    expect(within(top).getByRole("button", { name: "All wallets" })).toBeInTheDocument();
  });

  it("marks the saved data while offline", async () => {
    openDashboard(dashboardServices("offline"));
    const balance = await screen.findByRole("region", { name: "Total balance" });
    expect(await within(balance).findByText("Saved at 20:58")).toBeInTheDocument();
    expect(await within(tile("Top wallets")).findByText("Saved at 20:58")).toBeInTheDocument();
  });

  it("shows «Get started» without wallets: four steps and none done", async () => {
    openDashboard(dashboardServices("empty"));
    expect(await screen.findByRole("heading", { name: "Get started" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Start" })).toHaveLength(4);
    expect(screen.getByText("0 of 4 done")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Total balance" })).toBeNull();
  });

  it("keeps the places of the later tiles without their data (B04)", async () => {
    openDashboard(dashboardServices());
    await screen.findByText("Farm 014");
    for (const name of ["Quotes", "Statistics", "Current work", "Project progress", "Recent log"]) {
      expect(within(tile(name)).queryByRole("table")).toBeNull();
    }
  });

  it("refreshes the balances from the head and reads the dashboard again", async () => {
    const services = dashboardServices();
    const wallets = services.wallets;
    if (!wallets) throw new Error("the stub has wallets");
    const refresh = vi.fn(async () => ({ written: 1, failed: [] }));
    const overview = vi.fn(services.dashboard?.overview ?? (async () => Promise.reject()));
    const dashboard = services.dashboard && { ...services.dashboard, overview };
    openDashboard({
      ...services,
      wallets: { ...wallets, refresh },
      ...(dashboard ? { dashboard } : {}),
    });
    await screen.findByText("Farm 014");
    fireEvent.click(screen.getByRole("button", { name: "Refresh balances" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(2));
  });
});
