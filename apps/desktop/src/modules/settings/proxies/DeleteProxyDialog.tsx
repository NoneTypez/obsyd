import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProxyRow } from "../../../core/proxies-service";
import { useService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { TextField } from "../../../ui/TextField";
import { useAlive } from "../../../ui/useAlive";

/**
 * «Delete proxy?» (ST-05, S03): a proxy that profiles use asks for their number typed and says they go out without
 * one; an unused one asks nothing more. A refusal of the core (a profile in a going run) keeps the dialog open.
 */
export function DeleteProxyDialog(props: {
  row: ProxyRow;
  still: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t, plural } = useT();
  const id = useId();
  const proxies = useService("proxies");
  const alive = useAlive();
  const { row } = props;
  const [typed, setTyped] = useState("");
  const [phase, setPhase] = useState<"form" | "busy" | "refused" | "running">("form");
  const used = row.profiles > 0;
  const remove = () => {
    if (!proxies) return;
    setPhase("busy");
    proxies.remove(row.id).then(
      () => alive.current && props.onDone(),
      (error: unknown) =>
        alive.current && setPhase(error === "InActiveRun" ? "running" : "refused"),
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={!props.still}
      tone="danger"
      icon="trash"
      title={t("st.pxdel.title")}
      body={
        used
          ? plural("st.pxdel.used", row.profiles, { host: row.host })
          : t("st.pxdel.free", { host: row.host })
      }
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="delete"
          kind="danger"
          disabled={used && typed !== String(row.profiles)}
          loading={phase === "busy"}
          onClick={remove}
        >
          {t("st.pxdel.action")}
        </Button>,
      ]}
    >
      {used ? (
        <TextField
          id={`${id}-typed`}
          label={t("st.pxdel.prompt", { n: row.profiles })}
          mono
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      ) : null}
      {phase === "refused" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
      {phase === "running" ? <Banner tone="bad">{t("st.pxdel.busy")}</Banner> : null}
    </Dialog>
  );
}
