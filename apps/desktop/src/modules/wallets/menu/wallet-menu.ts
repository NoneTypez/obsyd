import type { Translator } from "../../../core/i18n/translator";
import type { WalletRow } from "../../../core/wallets-service";
import type { MenuEntry } from "../../../ui/Menu";

/** What the items of a wallet menu do. The ones of a single wallet take the wallet, the others every wallet
 * the menu acts on. */
export interface MenuActions {
  onOpen: (row: WalletRow) => void;
  onCopy: (row: WalletRow) => void;
  onKey: (walletId: string) => void;
  onSend: (walletId: string) => void;
  onAssign: (walletIds: string[]) => void;
  onExport: (walletIds: string[]) => void;
  onDelete: (walletIds: string[]) => void;
}

/**
 * The menu of the wallets screen (WL-09; W09, the reference `rowMenu`): one list for the «⋯» button of a row,
 * the right click, the Menu key and the «⋯» of the selection bar. Opened on a row that is the only wallet it
 * acts on, it starts with the actions of one wallet; on a row of a larger selection, or from the bar (no `row`),
 * it names how many wallets it acts on and offers only what applies to all of them. `transfers` are the two
 * exchange submenus (`ui/transfer/transfer-menu`).
 */
export function walletMenu(args: {
  tr: Translator;
  /** The row the menu was opened on; none for the selection bar. */
  row?: WalletRow | undefined;
  /** The wallets the menu acts on. */
  ids: string[];
  transfers: MenuEntry[];
  actions: MenuActions;
}): MenuEntry[] {
  const { tr, row, ids, actions } = args;
  const single = row !== undefined && ids.length === 1;
  const own: MenuEntry[] = single
    ? [
        { label: tr.t("wl.menu.open"), icon: "wallets", onSelect: () => actions.onOpen(row) },
        { label: tr.t("wl.menu.copy"), icon: "copy", onSelect: () => actions.onCopy(row) },
        { label: tr.t("wl.menu.key"), icon: "key", onSelect: () => actions.onKey(row.id) },
        { label: tr.t("wl.menu.send"), icon: "send", onSelect: () => actions.onSend(row.id) },
        "separator",
      ]
    : [{ head: tr.plural("tx.menu.wallets", ids.length) }];
  return [
    ...own,
    ...args.transfers,
    "separator",
    { label: tr.t("wl.menu.assign"), icon: "profiles", onSelect: () => actions.onAssign(ids) },
    { label: tr.t("tx.menu.export"), icon: "download", onSelect: () => actions.onExport(ids) },
    "separator",
    {
      label: tr.t("wl.menu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete(ids),
    },
  ];
}
