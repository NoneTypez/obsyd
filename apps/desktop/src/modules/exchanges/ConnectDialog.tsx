import type { ExchangesService } from "../../core/exchanges-service";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { Accepted, Checking, ConnectFields, Refused } from "./ConnectParts";
import type { ExchangeInfo } from "./exchanges-view";
import { type ConnectStart, useConnect } from "./use-connect";

/**
 * «Connect {name}» (EX-02, E02): the key, the secret and the passphrase where the exchange has one → «Check key»
 * → the rights the exchange reported, or why it refused → «Connect {name}». The secret lives in this dialog only.
 */
export function ConnectDialog(props: {
  info: ExchangeInfo;
  service: ExchangesService | undefined;
  start?: ConnectStart | undefined;
  still?: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const { info } = props;
  const flow = useConnect(props.service, info, t("ex.kind.main"), props.start);
  const vars = { name: info.name };
  const cancel = () => {
    flow.cancel();
    props.onClose();
  };
  const busy = flow.phase === "checking";
  const primary =
    flow.phase === "done" ? (
      <Button key="save" kind="primary" onClick={props.onClose}>
        {t("ex.conn.save", vars)}
      </Button>
    ) : (
      <Button
        key="check"
        kind="primary"
        {...(busy ? { loading: true } : { icon: "shield" as const })}
        disabled={!busy && !flow.ready}
        onClick={() => void flow.check()}
      >
        {busy ? t("ex.conn.checkingBtn") : t("ex.conn.check")}
      </Button>
    );
  return (
    <Dialog
      open
      size="md"
      onOpenChange={(open) => (open ? undefined : cancel())}
      autoFocus={props.still !== true}
      icon="exchanges"
      title={t("ex.conn.title", vars)}
      body={t("ex.conn.lead", vars)}
      footer={[
        <Button key="cancel" kind="ghost" onClick={cancel}>
          {t("common.button.cancel")}
        </Button>,
        primary,
      ]}
    >
      <ConnectFields form={flow.form} passphrase={info.passphrase} busy={busy} onEdit={flow.edit} />
      {busy ? <Checking name={info.name} /> : null}
      {flow.phase === "done" && flow.result ? (
        <Accepted name={info.name} result={flow.result} />
      ) : null}
      {flow.phase === "failed" && flow.refusal ? (
        <Refused name={info.name} refusal={flow.refusal} />
      ) : null}
    </Dialog>
  );
}
