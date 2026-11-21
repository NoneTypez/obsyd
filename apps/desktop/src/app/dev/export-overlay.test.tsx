import { render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import { createStubCore } from "../../core/stub/stub-core";
import { createAppRouter, initialRoute } from "../router";

// The dialog comes with a lazy module over a page that loads its own data: a busy machine needs more than 1 s.
const LAZY = { timeout: 5000 };

function openState(query: string) {
  const services = createStubCore(query);
  render(
    <ServicesProvider services={services}>
      <I18nProvider initial={services.dev.lang}>
        <RouterProvider
          router={createAppRouter("memory", initialRoute(services.dev), services.dev)}
        />
      </I18nProvider>
    </ServicesProvider>,
  );
}

afterEach(() => {
  window.__ready = undefined;
});

describe("the export dialog in the reference states of the stub core (C08)", () => {
  it("opens over the wallets page with the wallets ticked", async () => {
    openState("?screen=wallets&state=normal&overlay=export");
    const dialog = await screen.findByRole("dialog", { name: "Export data" }, LAZY);
    expect(await within(dialog).findByRole("checkbox", { name: "Wallets" })).toBeChecked();
    await waitFor(() => expect(window.__ready).toBe(true));
  });

  it("shows the result and only then tells the tools it is ready", async () => {
    openState("?screen=settings&state=normal&overlay=data-export-done-keys&tab=data");
    const done = await screen.findByRole("dialog", { name: "Export finished" }, LAZY);
    expect(done).toHaveTextContent("obsyd-export-2026-11-13/");
    expect(done).toHaveTextContent("77");
    await waitFor(() => expect(window.__ready).toBe(true));
  });

  it("does nothing for an overlay that is not an export", async () => {
    // «Send» (W07) opens its own dialog; the export one stays shut.
    openState("?screen=wallets&state=normal&overlay=send");
    await waitFor(() => expect(window.__ready).toBe(true));
    expect(screen.queryByRole("dialog", { name: "Export data" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Export finished" })).toBeNull();
  });
});

describe("the wallets screen opens its own export in the reference states (W08)", () => {
  it("draws one dialog, narrowed to the three selected wallets", async () => {
    openState("?screen=wallets&state=selected&overlay=export&sel=w0%2Cw1%2Cw2");
    const dialog = await screen.findByRole("dialog", { name: "Export data" }, LAZY);
    expect(await within(dialog).findByText("3 selected wallets")).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await waitFor(() => expect(window.__ready).toBe(true));
  });

  it("shows the result with the key column", async () => {
    openState("?screen=wallets&state=normal&overlay=export-done-keys");
    const done = await screen.findByRole("dialog", { name: "Export finished" }, LAZY);
    expect(done).toHaveTextContent("obsyd-wallets-2026-11-13.csv");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});
