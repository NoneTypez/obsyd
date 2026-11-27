import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRow, PluginsService } from "../../../core/plugins-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useAlive } from "../../../ui/useAlive";
import styles from "../Plugins.module.css";

type Change = (service: PluginsService) => Promise<unknown>;

/** Runs the change of a dialog; a refusal stays in the dialog as one line of the catalog. */
function useChange(service: PluginsService | undefined, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const alive = useAlive();
  const run = async (change: Change) => {
    if (!service || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await change(service);
      if (alive.current) onDone();
    } catch (refusal) {
      if (alive.current) setError(refusal === "InActiveRun" ? "pl.del.busy" : "pj.error.text");
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return { busy, error, run };
}

interface Props {
  row: PluginRow;
  service: PluginsService | undefined;
  /** A reference state keeps the focus off the controls for the still shot. */
  still: boolean;
  onClose: () => void;
  onDone: () => void;
}

function Confirm(
  props: Props & { danger: boolean; title: string; body: string; action: string; change: Change },
) {
  const { t } = useT();
  const change = useChange(props.service, props.onDone);
  const footer = [
    <Button key="cancel" kind="ghost" onClick={props.onClose}>
      {t("common.button.cancel")}
    </Button>,
    <Button
      key="go"
      kind={props.danger ? "danger" : "primary"}
      disabled={change.busy}
      onClick={() => void change.run(props.change)}
    >
      {props.action}
    </Button>,
  ];
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      icon={props.danger ? "trash" : "stop"}
      tone={props.danger ? "danger" : "default"}
      title={props.title}
      body={props.body}
      footer={footer}
      autoFocus={!props.still}
    >
      {change.error ? <p className={styles.failed}>{t(change.error)}</p> : null}
    </Dialog>
  );
}

/** «Disable {name}?» (PL-04): a plugin a project uses cannot be chosen for a new run while it is off. */
export function OffDialog(props: Props) {
  const { t, plural } = useT();
  const { row } = props;
  const adapter = row.kind === "adapter";
  const body = adapter
    ? t("pl.ad.off.body")
    : row.usedIn > 0
      ? plural("pl.off.body", row.usedIn)
      : t("pl.off.none");
  return (
    <Confirm
      {...props}
      danger={false}
      title={t("pl.off.title", { name: row.name })}
      body={body}
      action={t("pl.off.action")}
      change={(service) => service.setEnabled(row.id, false)}
    />
  );
}

/** «Delete {name}?» (PL-04): its tasks stay without a plugin, past runs keep their records. */
export function DeleteDialog(props: Props) {
  const { t, plural } = useT();
  const { row } = props;
  const adapter = row.kind === "adapter";
  const body = adapter
    ? t("pl.ad.del.body")
    : row.usedIn > 0
      ? plural("pl.del.body", row.usedIn)
      : t("pl.del.none");
  return (
    <Confirm
      {...props}
      danger
      title={t(adapter ? "pl.ad.del.title" : "pl.del.title", { name: row.name })}
      body={body}
      action={t(adapter ? "pl.ad.del.action" : "pl.del.action")}
      change={(service) => service.remove(row.id)}
    />
  );
}
