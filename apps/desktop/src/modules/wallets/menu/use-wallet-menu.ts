import { useEffect, useId, useMemo } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletMenuPreset } from "../../../core/stub/wallet-menu-presets";
import type { TransferDirection } from "../../../core/transfers-service";
import type { WalletRow } from "../../../core/wallets-service";
import type { MenuEntry } from "../../../ui/Menu";
import { rowMenuButton } from "../../../ui/table/rowMenuKey";
import { type SelectionStore, useSelection } from "../../../ui/table/selection";
import { type TransferPick, transferEntries } from "../../../ui/transfer/transfer-menu";
import { targetsKey, useTransferTargets } from "../../../ui/transfer/use-transfer-targets";
import type { OpenWallet } from "../columns";
import { copyAddress } from "../columns";
import { type MenuActions, walletMenu } from "./wallet-menu";

/** What the rows, their menu and the selection bar can do (W02 panel; W05 assign, delete, key; W07 send; W08
 * export; W09 transfers with an exchange). */
export interface WalletActions
  extends Pick<MenuActions, "onKey" | "onAssign" | "onExport" | "onDelete"> {
  onOpen: OpenWallet;
  /** «Send» of a wallet; the focus returns to `opener`. */
  onSend: (walletId: string, opener: HTMLElement) => void;
  /** A deposit to or a withdrawal from the chosen exchange for these wallets. */
  onTransfer: (pick: TransferPick, walletIds: string[], opener: () => HTMLElement | null) => void;
}

/** The menu of the wallets screen: the list of a row, the list of the selection bar, and when they open. */
export interface WalletMenu {
  row: (row: WalletRow) => MenuEntry[];
  bar: MenuEntry[];
  /** The id of the «⋯» button of the selection bar. */
  barId: string;
  onRowOpen: (row: WalletRow) => void;
  onBarOpen: (open: boolean) => void;
}

/**
 * The one menu of the wallets screen (WL-09; W09, ADR 0066). A menu opened on a row of a larger selection acts on
 * the whole selection, on any other row on that row alone (the table has made it the only selected one), and
 * from the selection bar on the selection: the selection store is the one source for all three. When a menu
 * opens, the core is asked what its exchange submenus show for those wallets. A reference state holds a menu and
 * one submenu open (`preset`).
 */
export function useWalletMenu(
  selection: SelectionStore,
  actions: WalletActions,
  preset?: WalletMenuPreset | undefined,
): WalletMenu {
  const tr = useT();
  const barId = useId();
  const chosen = useSelection(selection);
  const selected = useMemo(() => [...chosen], [chosen]);
  const selectedKey = useMemo(() => targetsKey(selected), [selected]);
  const { ask, of } = useTransferTargets();
  useEffect(() => {
    if (preset) ask(preset.ids);
  }, [preset, ask]);
  const own = (opener: () => HTMLElement | null): MenuActions => ({
    ...actions,
    onOpen: (row) => actions.onOpen(row, document.activeElement as HTMLElement),
    onCopy: copyAddress,
    onSend: (id) => actions.onSend(id, opener() ?? (document.activeElement as HTMLElement)),
  });
  const build = (row: WalletRow | undefined, open: TransferDirection | undefined) => {
    const many = row === undefined || (chosen.has(row.id) && chosen.size > 1);
    const ids = many ? selected : [row.id];
    const opener = () => (row ? rowMenuButton(row.id) : document.getElementById(barId));
    const transfers = transferEntries({
      tr,
      targets: of(many ? selectedKey : row.id),
      open,
      onPick: (pick) => actions.onTransfer(pick, ids, opener),
    });
    return walletMenu({ tr, row, ids, transfers, actions: own(opener) });
  };
  return {
    row: (row) => build(row, preset?.target === row.id ? preset.sub : undefined),
    bar: build(undefined, preset && !preset.target ? preset.sub : undefined),
    barId,
    onRowOpen: (row) => {
      const ids = selection.getState().ids;
      ask(ids.has(row.id) && ids.size > 1 ? [...ids] : [row.id]);
    },
    onBarOpen: (open) => {
      if (open) ask([...selection.getState().ids]);
    },
  };
}
