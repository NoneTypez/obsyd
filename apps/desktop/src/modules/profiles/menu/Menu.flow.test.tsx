import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubExport } from "../../../core/stub/stub-export";
import { createStubTransfers } from "../../../core/stub/stub-transfers";
import { devState, fakeProfiles, openProfiles } from "../testing";

// The menu of the profiles screen over the stub core (P06): what a row offers alone and in a selection, the
// transfers of the wallets of the chosen profiles, and the export of the profiles.

const ONE = [
  ...["Open", "Edit", "Move to group…", "Start run", "Export CSV"],
  ...["Deposit to exchange", "Withdraw from exchange", "Delete"],
];
const MANY = ONE.slice(2);
const THREE = ["farm014", "farm007", "farm022"];

function open(selected: string[] = []) {
  const profiles = fakeProfiles();
  const view = openProfiles({
    profiles,
    transfers: createStubTransfers(),
    export: createStubExport("normal"),
    dev: devState("normal", { group: "all", selected }),
  });
  return { ...view, profiles };
}

const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr") as HTMLElement;

async function rowMenu(name: string) {
  const button = within(await rowOf(name)).getByRole("button", { name: "More actions" });
  fireEvent.keyDown(button, { key: "Enter" });
  return screen.findByRole("menu");
}

const names = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);

async function submenu(item: string) {
  fireEvent.keyDown(await screen.findByRole("menuitem", { name: item }), { key: "ArrowRight" });
  return screen.findByRole("menu", { name: "Exchanges" });
}

describe("the menu of a profile row (P06)", () => {
  it("a row alone: open and edit lead to the page of the profile", async () => {
    const { router } = open();
    expect(names(await rowMenu("Farm 014"))).toEqual(ONE);
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/profiles/farm014"));
    expect(router.state.location.state).toEqual({ edit: true });
  });

  it("a row of a selection acts on every selected profile", async () => {
    open(THREE);
    const menu = await rowMenu("Farm 007");
    expect(within(menu).getByText("3 profiles")).toBeInTheDocument();
    expect(names(menu)).toEqual(MANY);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    expect(await screen.findByRole("dialog", { name: "Delete 3 profiles?" })).toBeInTheDocument();
  });

  it("the «⋯» of the selection bar opens the same menu", async () => {
    open(THREE);
    await screen.findByText("Farm 014");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions" }), { key: "Enter" });
    expect(names(await screen.findByRole("menu"))).toEqual(MANY);
  });

  it("a deposit goes from the wallets of the selected profiles to the chosen exchange", async () => {
    open(THREE);
    await rowMenu("Farm 007");
    const exchanges = await submenu("Deposit to exchange");
    const binance = await within(exchanges).findByRole("menuitem", { name: /Binance/ });
    expect(binance).toHaveTextContent("1 without address");
    fireEvent.click(binance);
    const dialog = await screen.findByRole("dialog", { name: "Deposit to Binance" });
    expect(await within(dialog).findByText("9 wallets")).toBeInTheDocument();
  });
});

describe("exporting profiles to CSV (P06)", () => {
  const dialog = () => screen.findByRole("dialog", { name: "Export data" });

  it("the toolbar exports every profile, the bar and the menu the selected ones", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    const all = await dialog();
    expect(within(all).getByRole("checkbox", { name: "Profiles" })).toBeChecked();
    expect(await within(all).findByText(/^All \d+ profiles$/)).toBeInTheDocument();
  });

  it("the selection narrows the export, and the secret columns start off", async () => {
    open(THREE);
    const bar = await screen.findByRole("toolbar", { name: "Selection actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Export CSV" }));
    const shown = await dialog();
    expect(await within(shown).findByText("3 selected profiles")).toBeInTheDocument();
    for (const name of [
      /^Proxy password/,
      /^Account passwords and tokens/,
      /^Private keys of the wallets/,
    ]) {
      expect(await within(shown).findByRole("checkbox", { name })).not.toBeChecked();
    }
  });
});
