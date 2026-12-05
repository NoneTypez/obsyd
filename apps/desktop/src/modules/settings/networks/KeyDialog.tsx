import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { NetworkSource } from "../../../core/settings-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { PasswordField } from "../../../ui/PasswordField";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Drain, KeyBox } from "../../../ui/Reveal";
import { type RevealStart, useSecretReveal } from "../../../ui/useSecretReveal";

const FORM = "source-key-form";

/**
 * «Show API key» (ST-02, S02): the master password again, then the key of the network's service for 20 seconds with
 * «Copy». The key lives in this dialog only and goes after its time, on the core's `RevealExpired` (a lock too) and
 * on «Close» (ADR 0097).
 */
export function KeyDialog(props: {
  source: NetworkSource;
  start?: RevealStart | undefined;
  /** A reference state keeps the focus out of the field. */
  still?: true | undefined;
  onClose: () => void;
}) {
  const { t } = useT();
  const settings = useService("settings");
  const { source } = props;
  const { step, submit } = useSecretReveal({
    reveal: settings && ((password) => settings.revealKey(source.network, password)),
    onExpired: settings?.onRevealExpired,
    start: props.start,
    onHidden: props.onClose,
  });
  const [password, setPassword] = useState("");
  useReadyHold(props.start !== undefined && step.kind !== "shown");
  const vars = { service: source.service ?? "", name: source.name, s: 20 };
  const common = {
    open: true,
    onOpenChange: (open: boolean) => (open ? undefined : props.onClose()),
    autoFocus: props.start === undefined && props.still !== true,
    icon: "lock" as const,
    title: t("st.key.reveal.title"),
  };
  if (step.kind === "shown") {
    const footer = [
      <Button key="close" kind="ghost" onClick={props.onClose}>
        {t("common.button.close")}
      </Button>,
      <Button
        key="copy"
        kind="primary"
        icon="copy"
        onClick={() => void navigator.clipboard?.writeText(step.value)}
      >
        {t("common.button.copy")}
      </Button>,
    ];
    return (
      <Dialog {...common} body={t("st.key.shown.body", vars)} footer={footer}>
        <Drain seconds={step.total} />
        <KeyBox value={step.value} />
      </Dialog>
    );
  }
  const footer = [
    <Button key="cancel" kind="ghost" onClick={props.onClose}>
      {t("common.button.cancel")}
    </Button>,
    <Button key="show" kind="primary" type="submit" form={FORM} loading={step.busy}>
      {t("st.key.reveal.action")}
    </Button>,
  ];
  return (
    <Dialog {...common} body={t("st.key.reveal.body", vars)} footer={footer}>
      <form
        id={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(password);
        }}
      >
        <PasswordField
          id="source-key-password"
          label={t("access.unlock.field")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={step.error === "password" ? t("access.unlock.error") : undefined}
        />
      </form>
      {step.error === "failed" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
    </Dialog>
  );
}
