import { render, screen } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { demoWallets } from "../core/stub/wallets-demo";
import { createAppRouter } from "./router";

describe("the Wallets section (W01)", () => {
  it("shows the wallets of the core with the actions of the page", async () => {
    const wallets = { list: () => Promise.resolve(demoWallets("normal")), refresh: vi.fn() };
    render(
      <ServicesProvider services={{ wallets }}>
        <I18nProvider initial="en">
          <RouterProvider router={createAppRouter("memory", "/wallets")} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("table", { name: "Wallets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate wallets" })).toBeInTheDocument();
  });
});
