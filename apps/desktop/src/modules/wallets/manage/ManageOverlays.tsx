import { useCallback, useState } from "react";
import { useService } from "../../../core/services";
import type { ManagePreset } from "../../../core/stub/stub-manage";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { AssignDialog } from "./AssignDialog";
import { DeleteDialog } from "./DeleteDialog";
import { KeyDialog } from "./KeyDialog";
import type { KeyStart } from "./use-key-reveal";

type Managing =
  | { kind: "assign" | "delete"; ids: string[]; still?: boolean; refused?: boolean }
  | { kind: "key"; walletId: string; start?: KeyStart | undefined; still?: boolean };

function fromPreset(
  preset: ManagePreset | undefined,
  selected: readonly string[],
): Managing | null {
  if (preset?.assign) {
    const { walletIds, error } = preset.assign;
    return { kind: "assign", ids: walletIds, still: true, refused: error };
  }
  if (preset?.remove) return { kind: "delete", ids: [...selected], still: true };
  if (preset?.key) {
    return { kind: "key", walletId: preset.key.walletId, start: preset.key.shown, still: true };
  }
  return null;
}

/** Which W05 dialog is open: assign, delete (both on wallet ids) or «Show key» (on one wallet). */
export function useManage(preset: ManagePreset | undefined, selected: readonly string[] = []) {
  const [managing, setManaging] = useState<Managing | null>(() => fromPreset(preset, selected));
  const assign = useCallback((ids: string[]) => setManaging({ kind: "assign", ids }), []);
  const remove = useCallback((ids: string[]) => setManaging({ kind: "delete", ids }), []);
  const showKey = useCallback((walletId: string) => setManaging({ kind: "key", walletId }), []);
  const close = useCallback(() => setManaging(null), []);
  return { managing, assign, remove, showKey, close };
}

export function ManageOverlays(props: {
  manage: ReturnType<typeof useManage>;
  rows: readonly WalletRow[];
  service: WalletsService | undefined;
  /** After a change: read the list again and forget the selection. */
  onChanged: () => void;
}) {
  const profiles = useService("profiles");
  const { managing, close } = props.manage;
  if (!managing) return null;
  if (managing.kind === "key") {
    const row = props.rows.find((wallet) => wallet.id === managing.walletId);
    if (!row) return null;
    return (
      <KeyDialog
        service={props.service}
        row={row}
        start={managing.start}
        still={managing.still === true}
        onClose={close}
      />
    );
  }
  const common = {
    wallets: props.service,
    rows: props.rows,
    walletIds: managing.ids,
    still: managing.still === true,
    onClose: close,
    onDone: props.onChanged,
  };
  if (managing.kind === "assign") {
    return <AssignDialog {...common} profiles={profiles} refused={managing.refused === true} />;
  }
  return <DeleteDialog {...common} />;
}
