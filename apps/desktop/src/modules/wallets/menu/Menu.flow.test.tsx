import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubTransfer } from "../../../core/stub/stub-transfer";
import { createStubTransfers } from "../../../core/stub/stub-transfers";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../testing";

// The menu of the wallets screen over the transfers of the reference (the stub core): what a row offers alone
// and in a selection, what the submenus say of each exchange, and the transfer dialog they open.

const DEMO = demoWallets("normal");
const ONE = [
  ...["Open", "Copy address", "Show key", "Send"],
  ...[
    "Deposit to exchange",
    "Withdraw from exchange",
    "Assign to profile…",
    "Export CSV",
    "Delete",
  ],
];
const MANY = ONE.slice(4);

function open() {
  const wallets = fakeWallets(DEMO);
  openWallets({
    wallets,
    transfers: createStubTransfers(),
    transfer: createStubTransfer(undefined),
  });
  return wallets;
}

const rowOf = async (label: string) =>
  (await screen.findByText(label)).closest("tr") as HTMLElement;

async function tick(...labels: string[]) {
  for (const label of labels) fireEvent.click(within(await rowOf(label)).getByRole("checkbox"));
}

async function rowMenu(label: string) {
  const button = within(await rowOf(label)).getByRole("button", { name: "More actions" });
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

const THREE = ["Farm 014 · EVM", "Farm 007 · SOL", "Cold storage · BTC"];

describe("the menu of a wallet row (W09)", () => {
  it("a row alone: the actions of one wallet, the transfers, assign, export and delete", async () => {
    open();
    const menu = await rowMenu("Farm 022 · EVM");
    expect(names(menu)).toEqual(ONE);
    expect(within(menu).queryByText(/wallets?$/)).toBeNull();
  });

  it("a row of a selection: the menu acts on every selected wallet", async () => {
    open();
    await tick(...THREE);
    const menu = await rowMenu("Farm 007 · SOL");
    expect(within(menu).getByText("3 wallets")).toBeInTheDocument();
    expect(names(menu)).toEqual(MANY);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    expect(await screen.findByRole("dialog", { name: "Delete 3 wallets?" })).toBeInTheDocument();
  });

  it("the «⋯» of the selection bar opens the same menu", async () => {
    open();
    await tick("Farm 014 · EVM", "Farm 007 · SOL");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions" }), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("2 wallets")).toBeInTheDocument();
    expect(names(menu)).toEqual(MANY);
  });

  it("«Send» opens the send dialog of the wallet", async () => {
    open();
    const menu = await rowMenu("Farm 022 · EVM");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Send" }));
    const dialog = await screen.findByRole("dialog", { name: "Send" });
    expect(dialog).toHaveTextContent("Farm 022 · EVM");
  });
});

describe("transfers between wallets and an exchange from the menu (W09)", () => {
  it("a deposit of the selection: each exchange says what it can take, the dialog opens for those wallets", async () => {
    open();
    await tick(...THREE);
    await rowMenu("Farm 007 · SOL");
    const exchanges = await submenu("Deposit to exchange");
    const rows = within(exchanges).getAllByRole("menuitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      ...["Binance1 without address", "Bybit1 without address"],
      ...["KuCoin2 without address", "Gate2 without address", "MXMEXCNo deposit address"],
      ...["OKX", "BXBingXNot connected", "HTHTXNot connected"],
    ]);
    fireEvent.click(within(exchanges).getByRole("menuitem", { name: /BingX/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(exchanges).getByRole("menuitem", { name: /Binance/ }));
    const dialog = await screen.findByRole("dialog", { name: "Deposit to Binance" });
    expect(within(dialog).getByText("3 wallets")).toBeInTheDocument();
    // The selection is the same for the bar, the menu and the dialog.
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("3 selected")).toBeInTheDocument();
  });

  it("a withdrawal to one wallet: an exchange that does not answer cannot pay", async () => {
    open();
    await rowMenu("Farm 022 · EVM");
    const exchanges = await submenu("Withdraw from exchange");
    const okx = within(exchanges).getByRole("menuitem", { name: /OKX/ });
    expect(okx).toHaveAttribute("aria-disabled", "true");
    expect(okx).toHaveTextContent("Not responding");
    fireEvent.click(within(exchanges).getByRole("menuitem", { name: /Binance/ }));
    const dialog = await screen.findByRole("dialog", { name: "Withdraw from Binance" });
    expect(within(dialog).getByText("Farm 022 · EVM")).toBeInTheDocument();
    expect(within(dialog).getByText("Own address of each wallet")).toBeInTheDocument();
  });

  it("from the selection bar the dialog takes the selected wallets", async () => {
    open();
    await tick("Farm 014 · EVM", "Farm 022 · EVM");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions" }), { key: "Enter" });
    const exchanges = await submenu("Deposit to exchange");
    fireEvent.click(within(exchanges).getByRole("menuitem", { name: /Binance/ }));
    const dialog = await screen.findByRole("dialog", { name: "Deposit to Binance" });
    expect(within(dialog).getByText("2 wallets")).toBeInTheDocument();
  });
});
