import type { Translator } from "../../../core/i18n/translator";
import type { ProfileRow } from "../../../core/profiles-service";
import type { MenuEntry } from "../../../ui/Menu";

/** What the items of a profile menu do: open and edit take the profile, the others every profile of the menu. */
export interface ProfileMenuActions {
  onOpen: (row: ProfileRow) => void;
  onEdit: (row: ProfileRow) => void;
  onMove: (profileIds: string[]) => void;
  onExport: (profileIds: string[]) => void;
  onDelete: (profileIds: string[]) => void;
}

/**
 * The menu of the profiles screen (PR-09; P06, the reference `rowMenu` of prototype screens/transfer.js): one list
 * for the «⋯» button of a row, the right click, the Menu key and the «⋯» of the selection bar. Opened on a row that
 * is the only profile it acts on, it starts with open and edit; on a row of a larger selection, or from the bar
 * (no `row`), it names how many profiles it acts on. «Start run» waits for the runs task (Q55). `transfers` are the
 * two exchange submenus (`ui/transfer/transfer-menu`) for the wallets of these profiles.
 */
export function profileMenu(args: {
  tr: Translator;
  /** The row the menu was opened on; none for the selection bar. */
  row?: ProfileRow | undefined;
  /** The profiles the menu acts on. */
  ids: string[];
  transfers: MenuEntry[];
  actions: ProfileMenuActions;
}): MenuEntry[] {
  const { tr, row, ids, actions } = args;
  const own: MenuEntry[] =
    row !== undefined && ids.length === 1
      ? [
          { label: tr.t("pr.menu.open"), icon: "profiles", onSelect: () => actions.onOpen(row) },
          { label: tr.t("pr.menu.edit"), icon: "edit", onSelect: () => actions.onEdit(row) },
        ]
      : [{ head: tr.plural("tx.menu.profiles", ids.length) }];
  return [
    ...own,
    { label: tr.t("pr.menu.move"), icon: "folder", onSelect: () => actions.onMove(ids) },
    { label: tr.t("pr.menu.run"), icon: "runs" },
    { label: tr.t("tx.menu.export"), icon: "download", onSelect: () => actions.onExport(ids) },
    "separator",
    ...args.transfers,
    "separator",
    {
      label: tr.t("pr.menu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete(ids),
    },
  ];
}
