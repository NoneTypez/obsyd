import { useEffect, useMemo, useState } from "react";
import { useService } from "../../core/services";
import { createSelectionStore } from "../../ui/table/selection";
import { useManage } from "./manage/ManageOverlays";
import { useWallets } from "./use-wallets";
import { useWalletsOverlays } from "./WalletsOverlays";
import type { WalletActions } from "./WalletsTable";
import { ALL_NETWORKS, filterWallets, type Owner } from "./wallets-view";

/**
 * The state of the wallets screen: the list, the filters (owner, search, network), the selection the table, the
 * bar and the dialogs share, and the dialogs. A reference state picks the filter, the rows and the dialog.
 */
export function useWalletsScreen() {
  const service = useService("wallets");
  const dev = useService("dev");
  const preset = dev?.wallets;
  const list = useWallets(service);
  const [owner, setOwner] = useState<Owner>(preset?.owner ?? "all");
  const [query, setQuery] = useState("");
  const [network, setNetwork] = useState(ALL_NETWORKS);
  const selection = useMemo(() => createSelectionStore(), []);
  const selected = preset?.selected;
  useEffect(() => {
    if (selected?.length) selection.getState().setAll(selected);
  }, [selection, selected]);
  const overlays = useWalletsOverlays(preset);
  const manage = useManage(preset, selected);
  const { load } = list;
  const all = load.kind === "ready" ? load.rows : [];
  const rows = useMemo(
    () => filterWallets(all, { owner, query, network }),
    [all, owner, query, network],
  );
  const actions: WalletActions = {
    onOpen: overlays.openPanel,
    onAssign: manage.assign,
    onDelete: manage.remove,
    onKey: manage.showKey,
    onExport: overlays.openExport,
  };
  const changed = () => {
    selection.getState().clear();
    list.reload();
  };
  const filters = { owner, setOwner, query, setQuery, network, setNetwork };
  return {
    service,
    dev,
    preset,
    list,
    all,
    rows,
    selection,
    overlays,
    manage,
    actions,
    changed,
    filters,
  };
}
