import { useEffect, useId, useMemo } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfileRow } from "../../../core/profiles-service";
import type { WalletMenuPreset } from "../../../core/stub/wallet-menu-presets";
import type { TransferDirection } from "../../../core/transfers-service";
import type { MenuEntry } from "../../../ui/Menu";
import { rowMenuButton } from "../../../ui/table/rowMenuKey";
import { type SelectionStore, useSelection } from "../../../ui/table/selection";
import { type TransferPick, transferEntries } from "../../../ui/transfer/transfer-menu";
import { targetsKey, useTransferTargets } from "../../../ui/transfer/use-transfer-targets";
import { type ProfileMenuActions, profileMenu } from "./profile-menu";

/** What the rows, their menu and the selection bar can do (P02 move and delete, P04 edit, P06 export and
 * transfers with an exchange). */
export interface ProfileActions extends ProfileMenuActions {
  /** A deposit to or a withdrawal from the chosen exchange for the wallets of the chosen profiles. */
  onTransfer: (pick: TransferPick, walletIds: string[], opener: () => HTMLElement | null) => void;
}

/** The menu of the profiles screen: the list of a row, the list of the selection bar, and when they open. */
export interface ProfileMenu {
  row: (row: ProfileRow) => MenuEntry[];
  bar: MenuEntry[];
  /** The id of the «⋯» button of the selection bar. */
  barId: string;
  onRowOpen: (row: ProfileRow) => void;
  onBarOpen: (open: boolean) => void;
}

/** The wallets of these profiles, from the list the core gave (`ProfileRow.walletIds`, ADR 0073). */
function walletsOf(rows: readonly ProfileRow[], profileIds: Iterable<string>): string[] {
  const chosen = new Set(profileIds);
  return rows.filter((row) => chosen.has(row.id)).flatMap((row) => row.walletIds);
}

/**
 * The one menu of the profiles screen (PR-09; P06, ADR 0073), as the wallets screen has it (W09): a menu opened on a
 * row of a larger selection acts on the whole selection, on any other row on that row alone, and from the selection
 * bar on the selection. Its transfers act on the wallets of those profiles: when a menu opens the core is asked what
 * its exchange submenus show for them; profiles without wallets ask nothing and the submenus stay without rows. A
 * reference state holds a menu and one submenu open (`preset`, whose ids are profiles).
 */
export function useProfileMenu(
  selection: SelectionStore,
  rows: readonly ProfileRow[],
  actions: ProfileActions,
  preset?: WalletMenuPreset | undefined,
): ProfileMenu {
  const tr = useT();
  const barId = useId();
  const chosen = useSelection(selection);
  const selected = useMemo(() => [...chosen], [chosen]);
  const { ask: askCore, of } = useTransferTargets();
  const ask = (walletIds: string[]) => {
    if (walletIds.length > 0) askCore(walletIds);
  };
  const presetWallets = useMemo(() => (preset ? walletsOf(rows, preset.ids) : []), [preset, rows]);
  useEffect(() => {
    if (presetWallets.length > 0) askCore(presetWallets);
  }, [presetWallets, askCore]);
  const build = (row: ProfileRow | undefined, open: TransferDirection | undefined) => {
    const many = row === undefined || (chosen.has(row.id) && chosen.size > 1);
    const ids = many ? selected : [row.id];
    const wallets = walletsOf(rows, ids);
    const opener = () => (row ? rowMenuButton(row.id) : document.getElementById(barId));
    const transfers = transferEntries({
      tr,
      targets: wallets.length > 0 ? of(targetsKey(wallets)) : undefined,
      open,
      onPick: (pick) => actions.onTransfer(pick, wallets, opener),
    });
    return profileMenu({ tr, row, ids, transfers, actions });
  };
  return {
    row: (row) => build(row, preset?.target === row.id ? preset.sub : undefined),
    bar: build(undefined, preset && !preset.target ? preset.sub : undefined),
    barId,
    onRowOpen: (row) => {
      const ids = selection.getState().ids;
      ask(walletsOf(rows, ids.has(row.id) && ids.size > 1 ? ids : [row.id]));
    },
    onBarOpen: (open) => {
      if (open) ask(walletsOf(rows, selection.getState().ids));
    },
  };
}
