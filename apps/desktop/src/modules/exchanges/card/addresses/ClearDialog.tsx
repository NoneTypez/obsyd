import { useState } from "react";
import type { DepositsService } from "../../../../core/deposits-service";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Banner } from "../../../../ui/Banner";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";

/** «Clear the addresses of N wallets?» (`addr-clear`): the wallets stay bound and are skipped in deposits. */
export function ClearDialog(props: {
  service: DepositsService | undefined;
  exchange: string;
  ids: string[];
  still?: boolean;
  onClose: () => void;
  onCleared: () => void;
}) {
  const { t, plural } = useT();
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const clear = async () => {
    if (!props.service) return;
    setStatus("busy");
    try {
      await props.service.clear(props.exchange, props.ids);
      props.onCleared();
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
      title={plural("ex.clear.title", props.ids.length)}
      body={t("ex.clear.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="go" kind="danger" loading={status === "busy"} onClick={() => void clear()}>
          {t("ex.clear.action")}
        </Button>,
      ]}
    >
      {status === "failed" ? <Banner tone="bad">{t("wl.error.text")}</Banner> : null}
    </Dialog>
  );
}
