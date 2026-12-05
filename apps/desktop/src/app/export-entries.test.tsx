import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { createStubCore } from "../core/stub/stub-core";
import { createAppRouter, initialRoute } from "./router";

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

const ENTRIES: [string, string][] = [
  ["?screen=exchanges&state=normal&overlay=exchange-export", "Exchange accounts"],
  ["?screen=exchange&state=normal&overlay=exchange-export&tab=accounts", "Exchange accounts"],
  ["?screen=exchange&state=normal&overlay=exchange-export&tab=balances", "Exchange balances"],
  [
    "?screen=exchange&state=normal&overlay=exchange-export&tab=addresses",
    "Exchange deposit addresses",
  ],
  ["?screen=projects&state=normal&overlay=project-export", "Projects"],
  ["?screen=project&state=normal&overlay=project-export&tab=checklist", "Project tasks"],
  ["?screen=project&state=normal&overlay=project-export&tab=volume", "Volume and fees"],
  ["?screen=runs&state=normal&overlay=run-export", "Runs"],
  ["?screen=plugins&state=normal&overlay=plugin-export", "Plugins"],
];

async function tickedIn(dialog: HTMLElement): Promise<string[]> {
  const list = await within(dialog).findByRole("list", { name: "Data sets" }, LAZY);
  return within(list)
    .getAllByRole("checkbox")
    .filter((box) => (box as HTMLInputElement).checked)
    .map((box) => box.getAttribute("aria-label") ?? "");
}

describe("every «Export CSV» ticks the set of its own table (O02, criterion 3)", () => {
  it.each(ENTRIES)("%s opens one dialog with %s alone", async (query, set) => {
    openState(query);
    const dialog = await screen.findByRole("dialog", { name: "Export data" }, LAZY);
    expect(await tickedIn(dialog)).toEqual([set]);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await waitFor(() => expect(window.__ready).toBe(true));
  });

  it("opens from a click on the page's button too", async () => {
    openState("?screen=runs&state=normal");
    await waitFor(() => expect(window.__ready).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    const dialog = await screen.findByRole("dialog", { name: "Export data" }, LAZY);
    expect(await tickedIn(dialog)).toEqual(["Runs"]);
  });
});
