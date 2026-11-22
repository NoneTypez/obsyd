import type { AccountRow } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { KeyValue } from "../../../ui/KeyValue";
import { Pill } from "../../../ui/Pill";
import { type RightName, type RightState, rightStates } from "./accounts-view";

function StatePill(props: { right: RightName; state: RightState }) {
  const { t } = useT();
  if (props.state === "unknown") return <Pill>{t("lg.none")}</Pill>;
  if (props.state === "off") return <Pill>{t("ex.right.off")}</Pill>;
  return props.right === "withdraw" ? (
    <Pill kind="stopped" icon="alert">
      {t("ex.right.on")}
    </Pill>
  ) : (
    <Pill kind="done">{t("ex.right.on")}</Pill>
  );
}

/** «Rights of …» (`perm-info`): what the last key check found; an unreported right reads «—» (Gate, HTX; Q74). */
export function RightsDialog(props: { row: AccountRow; still?: boolean; onClose: () => void }) {
  const { t } = useT();
  const { row } = props;
  const rows = rightStates(row.rights).map(({ right, state }) => ({
    key: t(`ex.right.${right}`),
    value: <StatePill right={right} state={state} />,
  }));
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      icon="shield"
      title={t("ex.perm.title", { label: row.label })}
      body={t("ex.perm.body")}
      footer={[
        <Button key="close" kind="primary" onClick={props.onClose}>
          {t("common.button.close")}
        </Button>,
      ]}
    >
      <KeyValue rows={rows} />
      {row.rights.withdraw === true ? <Banner>{t("ex.conn.withdrawWarn")}</Banner> : null}
    </Dialog>
  );
}
