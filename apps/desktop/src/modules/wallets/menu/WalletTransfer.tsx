import { useCallback, useState } from "react";
import { useNavigate } from "react-router";
import type { WalletTransferPreset } from "../../../core/stub/wallet-menu-presets";
import { TransferDialog } from "../../../ui/transfer/TransferDialog";
import type { TransferPick } from "../../../ui/transfer/transfer-menu";
import type { TransferStart } from "../../../ui/transfer/use-transfer";

interface Transferring extends TransferPick {
  walletIds: string[];
  /** A reference state: the token and the amount the dialog opens with. */
  start?: TransferStart;
  opener?: () => HTMLElement | null;
}

/** The transfer dialog of the wallets screen (W09): which one is open, for which wallets. */
export function useWalletTransfer(preset?: WalletTransferPreset | undefined) {
  const [transferring, setTransferring] = useState<Transferring | null>(preset ?? null);
  const open = useCallback(
    (pick: TransferPick, walletIds: string[], opener: () => HTMLElement | null) =>
      setTransferring({ ...pick, walletIds, opener }),
    [],
  );
  const close = useCallback(() => setTransferring(null), []);
  return { transferring, open, close };
}

/**
 * «Deposit to {exchange}» / «Withdraw from {exchange}» for the wallets a menu acted on: the one transfer dialog
 * of `ui/transfer` (E06). The selection of the page stays as it was while the dialog is open and after it closes.
 */
export function WalletTransfer(props: { transfer: ReturnType<typeof useWalletTransfer> }) {
  const { transferring, close } = props.transfer;
  const navigate = useNavigate();
  if (!transferring) return null;
  return (
    <TransferDialog
      direction={transferring.direction}
      exchange={transferring.exchange}
      walletIds={transferring.walletIds}
      start={transferring.start}
      onClose={close}
      onReview={(batch) => navigate("/wallets/batch", { state: { batch } })}
      {...(transferring.opener ? { returnFocus: transferring.opener } : {})}
    />
  );
}
