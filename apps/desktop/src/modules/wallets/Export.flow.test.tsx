import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubExport } from "../../core/stub/stub-export";
import { DEMO, rowMenu } from "./manage/manage.testing";
import { fakeWallets, openWallets } from "./testing";

const DEV = {
  screen: "wallets",
  state: "normal",
  overlay: undefined,
  lang: "en" as const,
  extra: {},
};

function open(selected: string[] = []) {
  openWallets({
    wallets: fakeWallets(DEMO),
    export: createStubExport("normal"),
    dev: { ...DEV, wallets: { owner: "all" as const, selected } },
  });
}

/** The «Export CSV» of the toolbar, not the one of the selection bar. */
function toolbarExport(): HTMLElement {
  const all = screen.getAllByRole("button", { name: "Export CSV" });
  const own = all.find((b) => !b.closest('[aria-label="Selection actions"]'));
  if (!own) throw new Error("no toolbar export button");
  return own;
}

const dialog = () => screen.findByRole("dialog", { name: "Export data" });

describe("exporting wallets to CSV (W08)", () => {
  it("opens the export of every wallet from the toolbar", async () => {
    open();
    await screen.findByText("Pool 0413");
    fireEvent.click(toolbarExport());
    const shown = await dialog();
    expect(await within(shown).findByText(/^All \d+ wallets$/)).toBeInTheDocument();
    expect(within(shown).getByRole("checkbox", { name: "Wallets" })).toBeChecked();
  });

  it("narrows the export to the selected wallets from the toolbar and the selection bar", async () => {
    open(["w0", "w1", "w2"]);
    const bar = await screen.findByRole("toolbar", { name: "Selection actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Export CSV" }));
    expect(await within(await dialog()).findByText("3 selected wallets")).toBeInTheDocument();
    fireEvent.keyDown(await dialog(), { key: "Escape" });
    fireEvent.click(toolbarExport());
    expect(await within(await dialog()).findByText("3 selected wallets")).toBeInTheDocument();
  });

  it("exports the one wallet of a row menu", async () => {
    open();
    await rowMenu("Pool 0413", "Export CSV");
    expect(await within(await dialog()).findByText("1 selected wallet")).toBeInTheDocument();
  });
});
