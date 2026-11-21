import { useId } from "react";
import type { EvmService } from "../../core/evm-service";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Banner } from "../Banner";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { TextField } from "../TextField";
import styles from "./Evm.module.css";
import { type EvmFields, type EvmStart, refusalText } from "./evm-form";
import { useAddEvm } from "./use-add-evm";

export interface AddEvmDialogProps {
  /** A reference state: the fields and the result to open with; the focus stays off the controls. */
  start?: EvmStart | undefined;
  onClose: () => void;
}

/**
 * «Add EVM network» (WL-08, W06, ADR 0047): name, chain id, RPC and symbol; «Check and add» lets the core ask the
 * RPC for its chain id and store the network when it matches. The wallets screen opens it; the settings screen
 * will too. Without the `evm` service it shows nothing.
 */
export function AddEvmDialog(props: AddEvmDialogProps) {
  const service = useService("evm");
  return service ? <Connected {...props} service={service} /> : null;
}

const FIELDS: { name: keyof EvmFields; label: string; mono: boolean }[] = [
  { name: "name", label: "wl.evm.name", mono: false },
  { name: "chainId", label: "wl.evm.chainId", mono: true },
  { name: "rpc", label: "wl.evm.rpc", mono: true },
  { name: "symbol", label: "wl.evm.symbol", mono: true },
];

function Connected(props: AddEvmDialogProps & { service: EvmService }) {
  const { t } = useT();
  const id = useId();
  const flow = useAddEvm(props.service, props.start);
  const { phase, checking } = flow;
  return (
    <Dialog
      open
      // The core cannot be stopped mid-check: closing then would leave a network stored behind «Cancel».
      onOpenChange={(open) => !open && !checking && props.onClose()}
      size="md"
      icon="globe"
      title={t("wl.evm.title")}
      body=""
      autoFocus={props.start === undefined}
      footer={
        <>
          <Button kind="ghost" onClick={props.onClose} disabled={checking}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" type="submit" form={id} disabled={!flow.ready} loading={checking}>
            {t("wl.evm.check")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          flow.submit();
        }}
      >
        {FIELDS.map((field) => (
          <TextField
            key={field.name}
            id={`${id}-${field.name}`}
            label={t(field.label)}
            mono={field.mono}
            value={flow.fields[field.name]}
            onChange={(event) => flow.edit(field.name, event.target.value)}
            disabled={checking}
          />
        ))}
      </form>
      {phase.kind === "refused" ? (
        <Banner tone="bad">
          {refusalText(t, phase.error, Number(flow.fields.chainId.trim()))}
        </Banner>
      ) : null}
      {phase.kind === "added" ? <Banner tone="ok">{t("wl.evm.ok")}</Banner> : null}
    </Dialog>
  );
}
