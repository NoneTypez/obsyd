import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import type { AccountRow } from "../../../core/exchanges-service";
import type { CardPreset } from "../../../core/stub/stub-exchange-card";
import type { TransferDirection } from "../../../core/transfers-service";
import type { SubForm } from "./sub-state";
import type { AccountsLoad } from "./use-exchange-card";

/** What stands over the card: a dialog on an account, «Add subaccount keys», «Disconnect» or a transfer (E06:
 * of the chosen wallets, or of every wallet with its own deposit address here). */
export type CardOverlay =
  | {
      kind: "transfer";
      direction: TransferDirection;
      walletIds?: string[] | undefined;
      /** The button that opened the dialog: the focus returns to it. */
      opener?: HTMLElement | undefined;
    }
  | { kind: "add"; start?: Partial<SubForm> | undefined }
  | { kind: "keys" | "rights" | "remove"; row: AccountRow }
  | { kind: "disconnect" };

/** «Change keys» from the exchanges list (E02) asks the card for the keys of the main account. */
export interface CardEntry {
  edit?: "main";
}

/**
 * The dialog of the card. A reference state opens its overlay on its target once the accounts are read; the list's
 * «Change keys» opens the keys of the main account the same way.
 */
export function useCardOverlays(accounts: AccountsLoad, preset: CardPreset | undefined) {
  const entry = useLocation().state as CardEntry | null;
  const [open, setOpen] = useState<CardOverlay | null>(() => {
    if (preset?.overlay === "transfer") {
      return { kind: "transfer", direction: preset.direction ?? "deposit" };
    }
    return preset?.overlay === "account-add" ? { kind: "add", start: preset.form } : null;
  });
  const [pending, setPending] = useState(() => {
    if (preset?.overlay === "perm-info" || preset?.overlay === "acc-remove") {
      return { kind: preset.overlay === "perm-info" ? "rights" : "remove", target: preset.target };
    }
    return entry?.edit === "main" ? { kind: "keys", target: undefined } : null;
  });
  useEffect(() => {
    if (!pending || accounts.kind !== "ready") return;
    const row = pending.target
      ? accounts.rows.find((candidate) => candidate.id === pending.target)
      : accounts.rows.find((candidate) => candidate.kind === "main");
    const kind = pending.kind as "keys" | "rights" | "remove";
    if (row) setOpen({ kind, row });
    setPending(null);
  }, [pending, accounts]);
  const still = preset?.overlay !== undefined;
  return { open, setOpen, still };
}
