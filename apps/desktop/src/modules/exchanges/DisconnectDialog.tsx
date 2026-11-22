import { useState } from "react";
import type { ExchangesService } from "../../core/exchanges-service";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../../ui/Banner";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import type { ExchangeInfo } from "./exchanges-view";

/** «Disconnect {name}?» (E02): every account of the exchange, its keys and deposit addresses go; funds stay. */
export function DisconnectDialog(props: {
  info: ExchangeInfo;
  service: ExchangesService | undefined;
  still?: boolean;
  onClose: () => void;
  /** Called instead of `onClose` once the exchange is gone (the card leaves for the list, E03). */
  onDisconnected?: () => void;
}) {
  const { t } = useT();
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  const vars = { name: props.info.name };
  const disconnect = async () => {
    if (!props.service) return;
    setStatus("busy");
    try {
      await props.service.disconnect(props.info.id);
      (props.onDisconnected ?? props.onClose)();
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
      title={t("ex.disc.title", vars)}
      body={t("ex.disc.body", vars)}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="go"
          kind="danger"
          loading={status === "busy"}
          onClick={() => void disconnect()}
        >
          {t("ex.disc.action")}
        </Button>,
      ]}
    >
      {status === "failed" ? <Banner tone="bad">{t("wl.error.text")}</Banner> : null}
    </Dialog>
  );
}
