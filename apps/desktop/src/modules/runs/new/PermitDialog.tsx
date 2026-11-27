import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { SumBox } from "../../../ui/Reveal";
import { TextField } from "../../../ui/TextField";
import styles from "./NewRun.module.css";
import { usePermitWords } from "./PermitStep";
import type { NewRunFlow } from "./use-new-run";

/**
 * «Start the run on 50 targets?» (prototype overlay `run-permit`): the targets and the limits, and the number of
 * targets typed exactly (ADR 0020) before «Start run» opens. The reference writes its own 50 into the title.
 */
export function PermitDialog(props: { flow: NewRunFlow; autoFocus?: boolean }) {
  const { t } = useT();
  const id = useId();
  const { flow } = props;
  const words = usePermitWords(flow);
  const [typed, setTyped] = useState("");
  const matches = words.count > 0 && typed.trim() === String(words.count);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && flow.setPermit(false)}
      icon="key"
      title={t("rn.permit.title").replace(t("rn.permit.value"), String(words.count))}
      body={t("rn.permit.body")}
      {...(props.autoFocus === false ? { autoFocus: false } : {})}
      footer={
        <>
          <Button kind="ghost" onClick={() => flow.setPermit(false)}>
            {t("common.button.cancel")}
          </Button>
          <Button kind="primary" disabled={!matches} onClick={() => flow.start(words.count)}>
            {t("rn.permit.action")}
          </Button>
        </>
      }
    >
      <div className={cls(styles.form)}>
        <SumBox
          rows={[
            { key: t("rn.perm.sum.targets"), value: words.targets },
            { key: t("rn.perm.sum.limits"), value: words.limits },
          ]}
        />
        <TextField
          id={`${id}-typed`}
          label={t("rn.permit.prompt")}
          mono
          inputMode="numeric"
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        {flow.failed ? <Banner tone="bad">{t("rn.error.text")}</Banner> : null}
      </div>
    </Dialog>
  );
}
