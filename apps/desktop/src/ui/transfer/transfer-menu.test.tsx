import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useT } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { TargetState, TransferDirection, TransferTargets } from "../../core/transfers-service";
import { Button } from "../Button";
import { DropdownMenu } from "../Menu";
import { renderUi } from "../testing";
import { type TransferPick, transferEntries } from "./transfer-menu";

const row = (id: string, name: string, state: TargetState, missing = 0) => ({
  id,
  name,
  state,
  missing,
});

// The core answers in its own order (OKX third); the menu shows the order of the exchanges screen.
const TARGETS: TransferTargets = {
  deposit: [
    row("binance", "Binance", "ok", 1),
    row("bybit", "Bybit", "ok", 2),
    row("okx", "OKX", "ok"),
    row("kucoin", "KuCoin", "ok", 5),
    row("gate", "Gate", "ok"),
    row("mexc", "MEXC", "noAddress", 3),
    row("bingx", "BingX", "notConnected"),
    row("htx", "HTX", "notConnected"),
  ],
  withdraw: [
    row("binance", "Binance", "ok"),
    row("okx", "OKX", "notResponding"),
    row("htx", "HTX", "unsupported"),
  ],
};

function Menu(props: {
  targets?: TransferTargets;
  open?: TransferDirection;
  onPick: (pick: TransferPick) => void;
}) {
  const items = transferEntries({ tr: useT(), ...props });
  return (
    <DropdownMenu
      defaultOpen
      trigger={<Button iconOnly icon="more" aria-label="Actions" />}
      items={items}
    />
  );
}

function show(open: TransferDirection | undefined, lang: Lang = "en", targets = TARGETS) {
  const onPick = vi.fn();
  renderUi(<Menu targets={targets} onPick={onPick} {...(open ? { open } : {})} />, { lang });
  return onPick;
}

const rows = async () =>
  within(await screen.findByRole("menu", { name: /Exchanges|Биржи/ })).getAllByRole("menuitem");

describe("the exchange submenus of a row menu (W09)", () => {
  it("offers a deposit and a withdrawal", async () => {
    show(undefined);
    const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(names).toEqual(["Deposit to exchange", "Withdraw from exchange"]);
  });

  it("lists the exchanges in the order of the exchanges screen with what the core says of each", async () => {
    show("deposit");
    expect((await rows()).map((item) => item.textContent)).toEqual([
      "Binance1 without address",
      "Bybit2 without address",
      "KuCoin5 without address",
      "Gate",
      "MXMEXCNo deposit address",
      "OKX",
      "BXBingXNot connected",
      "HTHTXNot connected",
    ]);
  });

  it("counts in the language of the screen", async () => {
    show("deposit", "ru");
    const texts = (await rows()).map((item) => item.textContent);
    expect(texts.slice(0, 3)).toEqual([
      "Binance1 без адреса",
      "Bybit2 без адреса",
      "KuCoin5 без адреса",
    ]);
  });

  it("opens a transfer on an exchange that can take part, and none on one that cannot", async () => {
    const onPick = show("withdraw");
    const [binance, okx, htx] = await rows();
    expect(okx).toHaveAttribute("aria-disabled", "true");
    expect(okx).toHaveTextContent("OKXNot responding");
    // The core has no withdrawals on HTX and the catalog no word for it: the row is off without a note.
    expect(htx).toHaveAttribute("aria-disabled", "true");
    expect(htx).toHaveTextContent(/^HTHTX$/);
    fireEvent.click(okx as HTMLElement);
    fireEvent.click(htx as HTMLElement);
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(binance as HTMLElement);
    expect(onPick).toHaveBeenCalledWith({ direction: "withdraw", exchange: "binance" });
  });

  it("draws no submenu until the core has answered", async () => {
    const onPick = vi.fn();
    renderUi(<Menu onPick={onPick} open="deposit" />);
    expect(await screen.findByRole("menuitem", { name: "Deposit to exchange" })).toBeVisible();
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(1));
  });
});
