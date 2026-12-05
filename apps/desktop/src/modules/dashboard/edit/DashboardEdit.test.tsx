import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStubCore } from "../../../core/stub/stub-core";
import { dashboardServices, openDashboard } from "../testing";

const tile = (name: string) => screen.getByRole("region", { name });
const place = (name: string) => tile(name).getAttribute("style") ?? "";
const open = (button: HTMLElement) => fireEvent.pointerDown(button, { button: 0 });

async function customize() {
  fireEvent.click(await screen.findByRole("button", { name: "Customize" }));
  await screen.findByRole("button", { name: "Done" });
}

describe("the edit mode of the dashboard (B05, DB-05)", () => {
  it("turns on with «Customize»: the head, the handles of every tile, and the tiles keep their data", async () => {
    const core = createStubCore("?screen=dashboard");
    const chart = vi.fn(core.portfolio?.chart ?? (async () => ({ points: [], latest: null })));
    openDashboard(dashboardServices("normal", { portfolio: { quotes: async () => [], chart } }));
    await waitFor(() => expect(chart).toHaveBeenCalledTimes(1));
    await customize();
    expect(screen.getByRole("button", { name: "Add widget" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset layout" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Customize" })).toBeNull();
    const balance = tile("Total balance");
    for (const name of ["Move widget", "Size", "Remove widget"]) {
      expect(within(balance).getByRole("button", { name })).toBeInTheDocument();
    }
    expect(within(balance).getByLabelText("Resize widget")).toBeInTheDocument();
    expect(within(balance).getByText("$184,326")).toBeInTheDocument();
    expect(chart).toHaveBeenCalledTimes(1);
  });

  it("makes the dimmed body and footer of every tile inactive while editing (Z02), and active again after", async () => {
    openDashboard(dashboardServices());
    await customize();
    const tiles = screen
      .getAllByRole("region")
      .filter((region) => region.hasAttribute("data-widget"));
    expect(tiles.length).toBeGreaterThan(3);
    for (const region of tiles) {
      expect(region.querySelector(":scope > [inert]"), region.dataset.widget).not.toBeNull();
      expect(
        within(region).getByRole("button", { name: "Move widget" }).closest("[inert]"),
      ).toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await screen.findByRole("button", { name: "Customize" });
    expect(document.querySelector("[data-widget] [inert]")).toBeNull();
  });

  it("removes a tile with «×» and adds it back from the gallery, which tells what each tile shows", async () => {
    openDashboard(dashboardServices());
    await customize();
    fireEvent.click(within(tile("Statistics")).getByRole("button", { name: "Remove widget" }));
    expect(screen.queryByRole("region", { name: "Statistics" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add widget" }));
    const gallery = await screen.findByRole("dialog", { name: "Add a widget" });
    expect(within(gallery).getByText("Choose what to show on the dashboard.")).toBeInTheDocument();
    expect(within(gallery).getByText(/Counters: profiles, wallets/)).toBeInTheDocument();
    expect(
      within(gallery).getByText("Visible only when you have open positions."),
    ).toBeInTheDocument();
    expect(within(gallery).queryByText("Total balance")).toBeNull();
    const add = within(gallery).getAllByRole("button", { name: "Add" });
    expect(add).toHaveLength(2);
    fireEvent.click(add[1] as HTMLElement);
    await waitFor(() => expect(within(gallery).queryByText("Statistics")).toBeNull());
    fireEvent.click(within(gallery).getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("region", { name: "Statistics" })).toBeInTheDocument();
  });

  it("picks a preset size from the size menu, with the current one checked", async () => {
    openDashboard(dashboardServices());
    await customize();
    open(within(tile("Total balance")).getByRole("button", { name: "Size" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Size")).toBeInTheDocument();
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual([
      "Medium5 × 3",
      "Large6 × 3",
      "Wide8 × 3",
      "Wide12 × 3",
      "Tall6 × 4",
    ]);
    expect(items[1]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(items[3] as HTMLElement);
    await waitFor(() => expect(place("Total balance")).toContain("--w: 12"));
  });

  it("moves a tile with the arrows of its handle and says where it went", async () => {
    openDashboard(dashboardServices());
    await customize();
    fireEvent.keyDown(within(tile("Statistics")).getByRole("button", { name: "Move widget" }), {
      key: "ArrowLeft",
    });
    expect(place("Statistics")).toContain("--x: 8");
    expect(screen.getByText("Statistics: column 9, row 1")).toBeInTheDocument();
  });

  it("resets to the default layout and writes every change before «Done» leaves the mode", async () => {
    const core = createStubCore("?screen=dashboard");
    const dashboard = core.dashboard;
    if (!dashboard) throw new Error("stub dashboard");
    const saveLayout = vi.fn(dashboard.saveLayout);
    openDashboard(dashboardServices("normal", { dashboard: { ...dashboard, saveLayout } }));
    await customize();
    fireEvent.click(within(tile("Quotes")).getByRole("button", { name: "Remove widget" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset layout" }));
    expect(await screen.findByRole("region", { name: "Quotes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Customize" })).toBeInTheDocument();
    expect(saveLayout).toHaveBeenCalledTimes(1);
    expect(await dashboard.layout()).toBeNull();
    expect(within(tile("Quotes")).queryByRole("button", { name: "Remove widget" })).toBeNull();
  });

  it("says that a change was not kept when the core refuses it", async () => {
    const dashboard = createStubCore("?screen=dashboard").dashboard;
    if (!dashboard) throw new Error("stub dashboard");
    const saveLayout = () => Promise.reject(new Error("refused"));
    openDashboard(dashboardServices("normal", { dashboard: { ...dashboard, saveLayout } }));
    await customize();
    fireEvent.click(within(tile("Quotes")).getByRole("button", { name: "Remove widget" }));
    expect(await screen.findByText(/^Nothing was changed\./)).toBeInTheDocument();
  });

  it("opens the reference states: edit-empty with its gallery, and the size menu of a tile", async () => {
    const empty = openDashboard(
      createStubCore("?screen=dashboard&state=edit-empty&overlay=edit-add"),
    );
    expect(await screen.findByText("No widgets on the dashboard")).toBeInTheDocument();
    const gallery = await screen.findByRole("dialog", { name: "Add a widget" });
    expect(within(gallery).getAllByRole("button", { name: "Add" })).toHaveLength(8);
    empty.unmount();

    openDashboard(createStubCore("?screen=dashboard&state=edit&overlay=size-menu&target=balance"));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitemradio", { name: /Large/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });
});
