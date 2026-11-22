import type { ExchangesService } from "../../../core/exchanges-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Refused } from "../ConnectParts";
import type { ExchangeInfo } from "../exchanges-view";
import { SubaccountFields } from "./SubaccountFields";
import type { SubForm, SubMode } from "./sub-state";
import { useSubaccount } from "./use-subaccount";

/**
 * «Add subaccount keys» (`account-add`) and «Change keys» of an account (E03): the keys go into the vault, the core
 * asks the exchange, and an accepted key closes the dialog; a refusal stays in it. The secret lives here only.
 */
export function SubaccountDialog(props: {
  info: ExchangeInfo;
  service: ExchangesService | undefined;
  mode: SubMode;
  id?: string | undefined;
  start?: Partial<SubForm> | undefined;
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { info, mode } = props;
  const flow = useSubaccount({ ...props, onDone: props.onDone });
  const cancel = () => {
    flow.cancel();
    props.onClose();
  };
  return (
    <Dialog
      open
      size="md"
      onOpenChange={(open) => (open ? undefined : cancel())}
      autoFocus={props.still !== true}
      icon="key"
      title={t(mode === "add" ? "ex.accadd.title" : "ex.accmenu.edit")}
      body={t("ex.accadd.lead")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={cancel}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="check"
          kind="primary"
          {...(flow.busy ? { loading: true } : { icon: "shield" as const })}
          disabled={!flow.busy && !flow.ready}
          onClick={() => void flow.send()}
        >
          {flow.busy ? t("ex.conn.checkingBtn") : t("ex.conn.check")}
        </Button>,
      ]}
    >
      <SubaccountFields
        mode={mode}
        form={flow.form}
        passphrase={info.passphrase}
        busy={flow.busy}
        onEdit={flow.edit}
      />
      {flow.refusal ? <Refused name={info.name} refusal={flow.refusal} /> : null}
    </Dialog>
  );
}
