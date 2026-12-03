import { render, screen, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import { createAppRouter } from "../router";

import { dev, open } from "./dev-test-utils";

describe("the kit page of the stub core", () => {
  it("fills the dashboard with the Buttons and Fields cards when the reference screen is kit", async () => {
    open("/dashboard", dev("kit"));
    // The first test of the file pays for the cold import of the whole router and the lazy kit page (CI load).
    const main = await screen.findByRole("main", {}, { timeout: 5000 });
    const buttons = await within(main).findByRole(
      "heading",
      { name: "Buttons" },
      { timeout: 5000 },
    );
    expect(buttons).toBeInTheDocument();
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
    await within(main).findAllByText(/Showing saved data from 20:58\./);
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

  it("puts the kit title and its action into the page head (C06)", async () => {
    open("/dashboard", dev("kit"));
    await screen.findByRole("heading", { name: "Status" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Shell components");
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("button", { name: "Refresh balances" })).toBeInTheDocument();
  });

  it("draws the dashboard, not the board, for any other reference screen", () => {
    open("/dashboard", dev("welcome"));
    const main = screen.getByRole("main");
    expect(within(main).getByRole("region", { name: "Total balance" })).toBeInTheDocument();
    expect(within(main).queryByRole("heading", { name: "Status" })).toBeNull();
  });
});
