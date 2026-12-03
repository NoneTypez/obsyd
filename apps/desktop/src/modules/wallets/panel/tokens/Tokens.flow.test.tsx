import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubTokens } from "../../../../core/stub/stub-wallet-tokens";
import { demoWallets } from "../../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../../testing";

const DEMO = demoWallets("normal");
const SHOWN = "0x1111111111111111111111111111111111111111";
const MINE = "0x3333333333333333333333333333333333333333";
const CONTRACT = "0x4444444444444444444444444444444444444444";
const panel = () => screen.getByRole("dialog", { name: "Farm 014 · EVM" });
const assets = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td > span > span:nth-child(2)")?.textContent);

/** The panel of the first wallet over the stub's found tokens: AIRX shown by the person, two hidden. */
async function open(label = "Farm 014 · EVM") {
  const wallets = fakeWallets(DEMO);
  const tokens = createStubTokens(true);
  wallets.panel.mockImplementation(() => Promise.resolve(tokens.panel()));
  wallets.setTokenHidden.mockImplementation(tokens.setTokenHidden);
  openWallets({ wallets });
  fireEvent.click(await screen.findByRole("button", { name: label }));
  return wallets;
}

describe("the found tokens of a wallet (W11)", () => {
  it("hides a found token from its menu, lists it with the hidden ones and shows another from there", async () => {
    const wallets = await open();
    const table = await within(panel()).findByRole("table");
    expect(assets(table)).toContain("AIRX");
    fireEvent.keyDown(within(panel()).getByRole("button", { name: "Actions with AIRX" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hide token" }));
    await waitFor(() => expect(assets(within(panel()).getByRole("table"))).not.toContain("AIRX"));
    expect(wallets.setTokenHidden).toHaveBeenCalledWith("evm:1", SHOWN, true);
    fireEvent.click(within(panel()).getByRole("button", { name: "Hidden tokens: 3" }));
    const list = await screen.findByRole("dialog", { name: "Hidden tokens" });
    expect(within(list).getAllByText("Hidden by you")).toHaveLength(2);
    expect(within(list).getByText("Looks like spam")).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("switch", { name: "Show LOOT" }));
    await waitFor(() =>
      expect(within(list).queryByRole("switch", { name: "Show LOOT" })).toBeNull(),
    );
    expect(wallets.setTokenHidden).toHaveBeenCalledWith("evm:1", MINE, false);
    fireEvent.click(within(list).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Hidden tokens" })).toBeNull());
    expect(assets(within(panel()).getByRole("table"))).toContain("LOOT");
  });

  it("gives a token the person showed back to the spam rule", async () => {
    const wallets = await open();
    await within(panel()).findByRole("table");
    fireEvent.keyDown(within(panel()).getByRole("button", { name: "Actions with AIRX" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Let OBSYD decide" }));
    await waitFor(() => expect(wallets.setTokenHidden).toHaveBeenCalledWith("evm:1", SHOWN, null));
  });

  it("adds a token by its contract and refreshes the wallet", async () => {
    const wallets = await open();
    await within(panel()).findByRole("table");
    fireEvent.click(within(panel()).getByRole("button", { name: "Add token by contract" }));
    const dialog = await screen.findByRole("dialog", { name: "Add token by contract" });
    const add = within(dialog).getByRole("button", { name: "Add token" });
    expect(add).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Token contract"), {
      target: { value: "0x12" },
    });
    expect(within(dialog).getByText(/0x and 40 hexadecimal characters/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Token contract"), {
      target: { value: CONTRACT },
    });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(
      await within(dialog).findByText("FICT added. Its balance shows after the refresh."),
    ).toBeInTheDocument();
    expect(wallets.addToken).toHaveBeenCalledWith("w0", "evm:56", CONTRACT);
    await waitFor(() => expect(wallets.refreshWallet).toHaveBeenCalledWith("w0"));
  });

  it("keeps the dialog open with the words of a refusal", async () => {
    const wallets = await open();
    wallets.addToken.mockRejectedValueOnce("TokenListed");
    await within(panel()).findByRole("table");
    fireEvent.click(within(panel()).getByRole("button", { name: "Add token by contract" }));
    const dialog = await screen.findByRole("dialog", { name: "Add token by contract" });
    fireEvent.change(within(dialog).getByLabelText("Token contract"), {
      target: { value: CONTRACT },
    });
    const add = within(dialog).getByRole("button", { name: "Add token" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(
      await within(dialog).findByText("OBSYD already reads this token for every wallet."),
    ).toBeInTheDocument();
    expect(wallets.refreshWallet).not.toHaveBeenCalled();
  });

  it("offers neither the hidden list nor a contract where they mean nothing", async () => {
    const wallets = fakeWallets(DEMO);
    openWallets({ wallets });
    fireEvent.click(await screen.findByRole("button", { name: "Farm 007 · SOL" }));
    const sol = await screen.findByRole("dialog", { name: "Farm 007 · SOL" });
    await within(sol).findByRole("table");
    expect(within(sol).queryByRole("button", { name: /Hidden tokens/ })).toBeNull();
    expect(within(sol).queryByRole("button", { name: "Add token by contract" })).toBeNull();
  });
});
