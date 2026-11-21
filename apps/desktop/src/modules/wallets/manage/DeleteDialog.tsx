import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Failed, namesOf } from "./ManageParts";

/**
 * «Delete» (WL-01 menu, W05): the wallets and their keys go, all or none; funds stay on the network. One wallet is
 * named, several are counted. The list is read again after a deletion.
 */
export function DeleteDialog(props: {
  wallets: WalletsService | undefined;
  rows: readonly WalletRow[];
  walletIds: string[];
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, plural } = useT();
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const count = props.walletIds.length;
  const vars = { label: namesOf(props.rows, props.walletIds), count };
  const remove = async () => {
    if (!props.wallets) return;
    setStatus("busy");
    try {
      await props.wallets.remove(props.walletIds);
      props.onDone();
      props.onClose();
    } catch {
      setStatus("failed");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      tone="danger"
      icon="trash"
      title={plural("wl.del.title", count, vars)}
      body={t("wl.del.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="delete"
          kind="danger"
          loading={status === "busy"}
          onClick={() => void remove()}
        >
          {plural("wl.del.action", count, vars)}
        </Button>,
      ]}
    >
      {status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
