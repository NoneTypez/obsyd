import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { PageActionsSlot } from "../../ui/PageHead";
import { DashboardPage } from "./DashboardPage";
import { dashboardServices } from "./testing";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

/** The page under a router that names where a link led. */
function open(services: Partial<CoreServices>) {
  return render(
    <MemoryRouter>
      <ServicesProvider services={services}>
        <I18nProvider initial="en">
          <PageActionsSlot>
            {(slot) => (
              <Routes>
                <Route
                  path="/"
                  element={
                    <>
                      {slot}
                      <DashboardPage />
                    </>
                  }
                />
                <Route path="*" element={<Where />} />
              </Routes>
            )}
          </PageActionsSlot>
        </I18nProvider>
      </ServicesProvider>
    </MemoryRouter>,
  );
}

const tile = (name: string) => screen.getByRole("region", { name });

describe("the tiles of B04 on the dashboard", () => {
  it("shows the quotes, the statistics, the runs that go on, the projects and the recent log", async () => {
    open(dashboardServices());
    await screen.findByText("$3,412.80");
    const quotes = within(tile("Quotes"));
    expect(quotes.getByText("ETH")).toBeTruthy();
    expect(quotes.getByText("+1.2%")).toBeTruthy();
    const stats = within(tile("Statistics"));
    for (const value of ["52", "112", "31", "4"]) expect(stats.getByText(value)).toBeTruthy();
    const work = within(tile("Current work"));
    expect(await work.findByText("Nebula L2 · claim")).toBeTruthy();
    expect(work.getByText("62 of 100 actions")).toBeTruthy();
    expect(work.getByText("$412 of $800 limit")).toBeTruthy();
    const projects = within(tile("Project progress"));
    expect(projects.getByText("Claim open")).toBeTruthy();
    expect(projects.getByText("45 of 52 profiles")).toBeTruthy();
    const log = within(tile("Recent log"));
    expect(log.getByText("Sui RPC: rate limit (429), retry in 30 s")).toBeTruthy();
    expect(log.getByText("Error · Data · 21:42")).toBeTruthy();
    expect(log.getByText(/^Helix Lend · daily: Farm 011, attempt 2 after an error\./)).toBeTruthy();
  });

  it("leads each footer to its section", async () => {
    const links: [string, string, string][] = [
      ["Current work", "All runs", "/runs"],
      ["Project progress", "All projects", "/projects"],
      ["Recent log", "Open log", "/log"],
    ];
    for (const [name, link, path] of links) {
      const view = open(dashboardServices());
      const region = await screen.findByRole("region", { name });
      const button = await within(region).findByRole("button", { name: link });
      fireEvent.click(button);
      expect(screen.getByTestId("where").textContent).toBe(path);
      view.unmount();
    }
  });

  it("lists the To Do when no run goes on; «Open» leads to the project's progress", async () => {
    open(dashboardServices("todo"));
    const todo = within(await screen.findByRole("region", { name: "To Do" }));
    expect(todo.getByText("Daily check-in")).toBeTruthy();
    expect(todo.getByText("38 of 52 profiles left")).toBeTruthy();
    fireEvent.click(todo.getByRole("button", { name: "Open: Daily check-in" }));
    expect(screen.getByTestId("where").textContent).toBe("/projects/helix-lend/progress");
  });

  it("says there is nothing to do when every task is done", async () => {
    const services = dashboardServices("todo");
    const dashboard = services.dashboard;
    if (!dashboard) throw new Error("the stub has a dashboard");
    const overview = async () => ({ ...(await dashboard.overview()), todo: [] });
    open({ ...services, dashboard: { ...dashboard, overview } });
    expect(await screen.findByText("Nothing to do. All project tasks are complete.")).toBeTruthy();
  });

  it("keeps the other tiles when one read fails, and retries it", async () => {
    const services = dashboardServices();
    const runs = services.runs;
    if (!runs) throw new Error("the stub has runs");
    const list = vi.fn().mockRejectedValueOnce("Storage").mockImplementation(runs.list);
    open({ ...services, runs: { ...runs, list } });
    const work = within(await screen.findByRole("region", { name: "Current work" }));
    const retry = await work.findByRole("button", { name: "Retry" });
    expect(within(tile("Statistics")).getByText("52")).toBeTruthy();
    fireEvent.click(retry);
    expect(await work.findByText("Nebula L2 · claim")).toBeTruthy();
  });

  it("refuses the quotes with their own words in the error state", async () => {
    open(dashboardServices("error"));
    const quotes = within(await screen.findByRole("region", { name: "Quotes" }));
    expect(
      await quotes.findByText("Rates are unavailable. Check the connection and try again."),
    ).toBeTruthy();
    expect(
      within(tile("Recent log")).getByText("Sui RPC: rate limit (429), retry in 30 s"),
    ).toBeTruthy();
  });

  it("shows the futures positions only when there are some", async () => {
    open(dashboardServices("futures"));
    const positions = within(await screen.findByRole("region", { name: "Futures positions" }));
    expect(positions.getByText("SUI-PERP")).toBeTruthy();
    expect(positions.getByText("−$30")).toBeTruthy();
    expect(positions.getByText("Price is close to liquidation")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Statistics" })).toBeNull();
  });

  it("has no futures tile without the positions of a core", async () => {
    const { positions: _, ...services } = dashboardServices("futures");
    open(services);
    await screen.findByText("$3,412.80");
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Futures positions" })).toBeNull(),
    );
    expect(tile("Statistics")).toBeTruthy();
  });
});
