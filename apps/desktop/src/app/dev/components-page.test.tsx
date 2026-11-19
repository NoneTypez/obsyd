import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import { createStubCore } from "../../core/stub/stub-core";
import { createAppRouter } from "../router";
import { dev, open } from "./dev-test-utils";

describe("the components playground of the stub core", () => {
  it("is at /dev/components and shows every control", async () => {
    open("/dev/components", dev("kit"));
    // The first test pays for loading the lazy page; under the load of the whole run that can pass a second.
    expect(
      await screen.findByRole("heading", { name: "Switch" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Side" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Enabled" })).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
  });

  it("shows the status, loading, empty and error states (C02)", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "States" })).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThan(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load this data");
    expect(screen.getByText("Nothing to do. All project tasks are complete.")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
  });

  it("opens every dialog, the drawer and a toast from the Overlays card (C03)", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Overlays" })).toBeInTheDocument();
    for (const [button, title] of [
      ["Confirm", "Remove this proxy?"],
      ["Danger", "Delete profile Farm 014?"],
      ["Typed", "Delete all wallets in the pool?"],
      ["Drawer", "Add a widget"],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: button }));
      expect(await screen.findByRole("dialog", { name: title })).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    }
    fireEvent.click(screen.getByRole("button", { name: "Toast" }));
    expect(await screen.findByText("Balances updated")).toBeInTheDocument();
  });

  it("shows the menus, the select menu and a tooltip in the Menus card (C04)", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Menus" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name: "Row menu" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Move to group…" })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    fireEvent.contextMenu(screen.getByText("Right click here"));
    expect(await screen.findByRole("menuitem", { name: "Copy address" })).toBeInTheDocument();
  });

  it("shows tabs, steps, key and value rows and the way back in the Layout card (C06)", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Layout" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Accounts" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("list", { name: "Batch send" })).toBeInTheDocument();
    expect(screen.getByRole("term")).toHaveTextContent("Group");
    expect(screen.getByRole("button", { name: "All profiles" })).toBeInTheDocument();
  });

  it("shows a table of 48 wallets and a switch to 5 000 in the Table card (C05)", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Table" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Wallets" });
    expect(table).toHaveAttribute("aria-rowcount", "49");
    fireEvent.click(screen.getByRole("button", { name: "5,000 rows" }));
    expect(screen.getByRole("table", { name: "Wallets" })).toHaveAttribute("aria-rowcount", "5001");
    expect(screen.getByRole("checkbox", { name: "Select all wallets" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all wallets" }));
    expect(screen.getByRole("toolbar", { name: "Selection actions" })).toHaveTextContent(
      "5,000 selected",
    );
  });

  it("does not exist without the stub core: the path goes to the dashboard", () => {
    open("/dev/components");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });

  it("opens the export dialog over the stub export from the Overlays card (C08)", async () => {
    const services = createStubCore("?screen=kit&state=normal");
    render(
      <ServicesProvider services={services}>
        <I18nProvider>
          <RouterProvider router={createAppRouter("memory", "/dev/components", services.dev)} />
        </I18nProvider>
      </ServicesProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }, { timeout: 5000 }));
    const dialog = await screen.findByRole("dialog", { name: "Export data" });
    expect(await within(dialog).findByRole("checkbox", { name: "Wallets" })).toBeChecked();
  });
});
