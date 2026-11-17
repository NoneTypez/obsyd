import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import type { ScreenSelection } from "../../core/stub/dev-params";
import { createAppRouter } from "../router";

beforeEach(() => {
  document.documentElement.style.setProperty("--dur-delay", "280ms");
  document.documentElement.style.setProperty("--space-3", "12px");
});

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
});

const dev = (screen: string): ScreenSelection => ({
  screen,
  state: "normal",
  overlay: undefined,
  lang: "en",
  extra: {},
});

function open(path: string, selection?: ScreenSelection) {
  return render(
    <ServicesProvider services={selection ? { dev: selection } : {}}>
      <I18nProvider>
        <RouterProvider router={createAppRouter("memory", path, selection)} />
      </I18nProvider>
    </ServicesProvider>,
  );
}

describe("the kit page of the stub core", () => {
  it("fills the dashboard with the Buttons and Fields cards when the reference screen is kit", async () => {
    open("/dashboard", dev("kit"));
    const main = await screen.findByRole("main");
    expect(await within(main).findByRole("heading", { name: "Buttons" })).toBeInTheDocument();
    expect(within(main).getByRole("heading", { name: "Fields" })).toBeInTheDocument();
    expect(within(main).getAllByRole("button", { name: "Start run" })).toHaveLength(2);
    expect(
      within(main).getByLabelText("Profile name", { selector: "input[value='Farm 014']" }),
    ).toBeInTheDocument();
  });

  it("shows the kit texts in Russian too", async () => {
    render(
      <ServicesProvider services={{ dev: { ...dev("kit"), lang: "ru" } }}>
        <I18nProvider initial="ru">
          <RouterProvider
            router={createAppRouter("memory", "/dashboard", { ...dev("kit"), lang: "ru" })}
          />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Кнопки" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поля" })).toBeInTheDocument();
  });

  it("shows the Status and Runs and limits cards (C02)", async () => {
    open("/dashboard", dev("kit"));
    const main = await screen.findByRole("main");
    expect(await within(main).findByRole("heading", { name: "Status" })).toBeInTheDocument();
    expect(within(main).getByRole("heading", { name: "Runs and limits" })).toBeInTheDocument();
    expect(within(main).getAllByRole("progressbar", { name: "Progress" })).toHaveLength(2);
    expect(within(main).getByText("62 of 100 actions")).toBeInTheDocument();
    expect(within(main).getByText("$412 of $800 limit")).toBeInTheDocument();
    expect(within(main).getByText("Stopped by limit")).toBeInTheDocument();
    expect(within(main).getByText("Not connected")).toBeInTheDocument();
  });

  it("puts the offline banner with Retry over the board in the offline state", async () => {
    open("/dashboard", { ...dev("kit"), state: "offline" });
    const main = await screen.findByRole("main");
    await within(main).findByRole("heading", { name: "Status" });
    const banners = within(main).getAllByRole("status");
    expect(banners[0]).toHaveTextContent("Showing saved data from 20:58.");
    expect(
      within(banners[0] as HTMLElement).getByRole("button", { name: "Retry" }),
    ).toBeInTheDocument();
  });

  it("has no offline banner over the board in the normal state", async () => {
    open("/dashboard", dev("kit"));
    const main = await screen.findByRole("main");
    await within(main).findByRole("heading", { name: "Status" });
    expect(within(main).queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("leaves the dashboard empty for any other reference screen and without the stub core", () => {
    open("/dashboard", dev("welcome"));
    expect(screen.getByRole("main")).toBeEmptyDOMElement();
  });
});

describe("the components playground of the stub core", () => {
  it("is at /dev/components and shows every control", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Switch" })).toBeInTheDocument();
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

  it("does not exist without the stub core: the path goes to the dashboard", () => {
    open("/dev/components");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });
});
