import { useState } from "react";
import type { AccountRow, ExchangesService } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";

/** «Remove {label}?» (`acc-remove`): the keys and the deposit addresses of a sub-account go; funds stay. */
export function RemoveAccountDialog(props: {
  row: AccountRow;
  service: ExchangesService | undefined;
  still?: boolean;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const { t } = useT();
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const remove = async () => {
    if (!props.service) return;
    setStatus("busy");
    try {
      await props.service.forget(props.row.id);
      props.onRemoved();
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
      title={t("ex.accrm.title", { label: props.row.label })}
      body={t("ex.accrm.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="go" kind="danger" loading={status === "busy"} onClick={() => void remove()}>
          {t("ex.accrm.action")}
        </Button>,
      ]}
    >
      {status === "failed" ? <Banner tone="bad">{t("wl.error.text")}</Banner> : null}
    </Dialog>
  );
}
