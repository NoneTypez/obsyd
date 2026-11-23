import { describe, expect, it, vi } from "vitest";
import { CATALOGS } from "../../../core/i18n/catalog";
import { createTranslator } from "../../../core/i18n/translator";
import { demoWallets } from "../../../core/stub/wallets-demo";
import type { MenuEntry } from "../../../ui/Menu";
import { type MenuActions, walletMenu } from "./wallet-menu";

const [first] = demoWallets("normal");
if (!first) throw new Error("the demo list has a first wallet");

const TRANSFERS: MenuEntry[] = [
  { label: "Deposit to exchange", items: [] },
  { label: "Withdraw from exchange", items: [] },
];

function actions(): MenuActions {
  return {
    onOpen: vi.fn(),
    onCopy: vi.fn(),
    onKey: vi.fn(),
    onSend: vi.fn(),
    onAssign: vi.fn(),
    onExport: vi.fn(),
    onDelete: vi.fn(),
  };
}

/** What the menu reads as, top to bottom: `—` a separator, `[…]` the head. */
const shape = (entries: MenuEntry[]) =>
  entries.map((entry) => {
    if (entry === "separator") return "—";
    return "head" in entry ? `[${entry.head}]` : entry.label;
  });

const pick = (entries: MenuEntry[], label: string) => {
  const entry = entries.find((e) => e !== "separator" && "label" in e && e.label === label);
  if (entry && entry !== "separator" && "onSelect" in entry) entry.onSelect?.();
};

describe("the menu of a wallet row (WL-09, W09): one list for the row and for the selection", () => {
  const tr = createTranslator("en", CATALOGS);

  it("one wallet: its own actions, the transfers, then assign, export and delete", () => {
    const menu = walletMenu({
      tr,
      row: first,
      ids: [first.id],
      transfers: TRANSFERS,
      actions: actions(),
    });
    expect(shape(menu)).toEqual([
      ...["Open", "Copy address", "Show key", "Send", "—"],
      ...["Deposit to exchange", "Withdraw from exchange", "—"],
      ...["Assign to profile…", "Export CSV", "—", "Delete"],
    ]);
    expect(menu.at(-1)).toMatchObject({ danger: true });
  });

  it("a row of a selection: says how many wallets and leaves the actions of one wallet out", () => {
    const ids = [first.id, "w1", "w2"];
    const menu = walletMenu({ tr, row: first, ids, transfers: TRANSFERS, actions: actions() });
    expect(shape(menu)).toEqual([
      ...["[3 wallets]", "Deposit to exchange", "Withdraw from exchange", "—"],
      ...["Assign to profile…", "Export CSV", "—", "Delete"],
    ]);
  });

  it("the selection bar: the same list with its head, also for one wallet", () => {
    const menu = walletMenu({ tr, ids: [first.id], transfers: TRANSFERS, actions: actions() });
    expect(shape(menu)[0]).toBe("[1 wallet]");
    expect(shape(menu)).not.toContain("Open");
    const ru = walletMenu({
      tr: createTranslator("ru", CATALOGS),
      ids: ["w0", "w1", "w2", "w3", "w4"],
      transfers: TRANSFERS,
      actions: actions(),
    });
    expect(shape(ru)[0]).toBe("[5 кошельков]");
  });

  it("acts on every wallet of the menu", () => {
    const ids = [first.id, "w1", "w2"];
    const done = actions();
    const menu = walletMenu({ tr, row: first, ids, transfers: TRANSFERS, actions: done });
    pick(menu, "Assign to profile…");
    pick(menu, "Export CSV");
    pick(menu, "Delete");
    expect(done.onAssign).toHaveBeenCalledWith(ids);
    expect(done.onExport).toHaveBeenCalledWith(ids);
    expect(done.onDelete).toHaveBeenCalledWith(ids);
    const one = walletMenu({
      tr,
      row: first,
      ids: [first.id],
      transfers: TRANSFERS,
      actions: done,
    });
    for (const label of ["Open", "Copy address", "Show key", "Send"]) pick(one, label);
    expect(done.onOpen).toHaveBeenCalledWith(first);
    expect(done.onCopy).toHaveBeenCalledWith(first);
    expect(done.onKey).toHaveBeenCalledWith(first.id);
    expect(done.onSend).toHaveBeenCalledWith(first.id);
  });
});
