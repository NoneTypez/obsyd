import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { DropdownMenu, type MenuEntry } from "./Menu";
import { renderUi } from "./testing";

// What the row menu of wallets and profiles needs from the shared menu (W09): a head that says how many rows
// the menu acts on, rows of a submenu with a logo and a quiet note, and rows that are shown but cannot be chosen.

function open(items: MenuEntry[], side?: "top" | "bottom") {
  renderUi(
    <DropdownMenu
      defaultOpen
      {...(side ? { side } : {})}
      trigger={<Button iconOnly icon="more" aria-label="Actions" />}
      items={items}
    />,
  );
}

const EXCHANGES = (onPick = () => {}): MenuEntry[] => [
  { label: "Binance", lead: <i data-testid="logo" />, note: "1 without address", onSelect: onPick },
  { label: "BingX", note: "Not connected", disabled: true, onSelect: onPick },
];

describe("menu entries of a row menu (W09)", () => {
  it("draws a head that is not an item", async () => {
    open([{ head: "3 wallets" }, { label: "Delete", icon: "trash" }]);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("3 wallets")).toBeInTheDocument();
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
  });

  it("draws a logo in place of the icon and a note at the end of a row", async () => {
    const onPick = vi.fn();
    open(EXCHANGES(onPick));
    const row = await screen.findByRole("menuitem", { name: /Binance/ });
    expect(within(row).getByTestId("logo")).toBeInTheDocument();
    expect(within(row).getByText("1 without address")).toBeInTheDocument();
    fireEvent.click(row);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("shows a row that cannot be chosen with its reason and does not choose it", async () => {
    const onPick = vi.fn();
    open(EXCHANGES(onPick));
    const row = await screen.findByRole("menuitem", { name: /BingX/ });
    expect(row).toHaveAttribute("aria-disabled", "true");
    expect(within(row).getByText("Not connected")).toBeInTheDocument();
    fireEvent.click(row);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("names a submenu, and opens it on show when asked", async () => {
    open([
      {
        label: "Deposit to exchange",
        icon: "send",
        items: EXCHANGES(),
        sub: { label: "Exchanges", open: true },
      },
    ]);
    const sub = await screen.findByRole("menu", { name: "Exchanges" });
    expect(within(sub).getAllByRole("menuitem")).toHaveLength(2);
  });

  it("draws no box for a submenu whose rows are not known yet", async () => {
    open([{ label: "Deposit to exchange", items: [], sub: { label: "Exchanges", open: true } }]);
    expect(await screen.findByRole("menuitem", { name: "Deposit to exchange" })).toBeVisible();
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(1));
  });

  it("opens above its button when asked", async () => {
    open([{ label: "Delete" }], "top");
    expect(await screen.findByRole("menu")).toHaveAttribute("data-side", "top");
  });
});
