import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { NetworkSource } from "../../../core/settings-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { PasswordField } from "../../../ui/PasswordField";
import { Radio, RadioGroup } from "../../../ui/Radio";
import { TextField } from "../../../ui/TextField";
import styles from "./Networks.module.css";
import { KEPT_MASK, type SourceStep } from "./source-form";
import { useSourceDialog } from "./use-source-dialog";

function Action(props: { step: SourceStep; form: string }) {
  const { t } = useT();
  if (props.step === "ok") {
    return (
      <Button kind="primary" type="submit" form={props.form}>
        {t("common.button.save")}
      </Button>
    );
  }
  const checking = props.step === "checking";
  return (
    <Button kind="primary" type="submit" form={props.form} loading={checking}>
      {t(checking ? "st.netdlg.checking" : "st.netdlg.check")}
    </Button>
  );
}

function typedKey(value: string, kept: boolean): string {
  return kept ? value.replaceAll("•", "") : value;
}

function SourceFields(props: { id: string; flow: ReturnType<typeof useSourceDialog> }) {
  const { t } = useT();
  const { id, flow } = props;
  const { form } = flow;
  const checking = form.step === "checking";
  const own = form.mode === "custom";
  return (
    <>
      <RadioGroup
        name={`${id}-mode`}
        label={t("st.netdlg.mode")}
        value={form.mode}
        onChange={(mode) => flow.change({ mode: mode === "custom" ? "custom" : "default" })}
      >
        <Radio value="default" label={t("st.netdlg.mode.default")} disabled={checking} />
        <Radio value="custom" label={t("st.netdlg.mode.custom")} disabled={checking} />
      </RadioGroup>
      <TextField
        id={`${id}-url`}
        label={t("st.netdlg.url")}
        mono
        invalid={flow.invalid === "url"}
        value={own ? form.url : ""}
        disabled={!own || checking}
        onChange={(event) => flow.change({ url: event.target.value })}
      />
      <PasswordField
        id={`${id}-key`}
        label={t("st.netdlg.key")}
        hint={t("st.netdlg.key.hint")}
        mono
        invalid={flow.invalid === "key"}
        value={own && form.kept ? KEPT_MASK : own ? form.key : ""}
        disabled={!own || checking}
        // Typing over the dots replaces the kept key; emptying the field drops it.
        onChange={(event) =>
          flow.change({ key: typedKey(event.target.value, form.kept), kept: false })
        }
      />
    </>
  );
}

/** «Source for {network}» (ST-02): the public RPC or an own one with the API key of its service, checked first. */
export function SourceDialog(props: {
  source: NetworkSource;
  start?: { step: SourceStep; replyMs: number } | undefined;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const flow = useSourceDialog(props);
  const { form } = flow;
  const checking = form.step === "checking";
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !checking && flow.close()}
      size="md"
      icon="link"
      title={t("st.netdlg.title", { name: props.source.name })}
      body=""
      autoFocus={props.start === undefined}
      footer={
        <>
          <Button kind="ghost" onClick={flow.close} disabled={checking}>
            {t("common.button.cancel")}
          </Button>
          <Action step={form.step} form={id} />
        </>
      }
    >
      <form
        id={id}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void (form.step === "ok" ? flow.save() : flow.check());
        }}
      >
        <SourceFields id={id} flow={flow} />
        {form.step === "ok" ? (
          <Banner tone="ok">{t("st.netdlg.ok", { ms: flow.replyMs })}</Banner>
        ) : null}
        {form.step === "fail" ? <Banner tone="bad">{t("st.netdlg.fail")}</Banner> : null}
      </form>
    </Dialog>
  );
}
