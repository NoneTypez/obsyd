import { useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../../core/profiles-service";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { PasswordField } from "../../../../ui/PasswordField";
import { useReadyHold } from "../../../../ui/ReadySignal";
import { Drain, KeyBox, SumBox } from "../../../../ui/Reveal";
import { type RevealStart, useSecretReveal } from "../../../../ui/useSecretReveal";
import { Failed } from "../../dialogs/Failed";
import { accountKindKey } from "../profile-route";
import type { Account } from "./account-form";

const FORM = "secret-reveal-form";

/**
 * «Show secret» (PR-08, P04): the master password again, then the password or token with its profile, service and
 * login, the time left and «Copy». The value lives in this dialog only and goes after its time, on the core's
 * `RevealExpired` (a lock too) and on «Close» (ADR 0071).
 */
export function SecretDialog(props: {
  service: ProfilesService | undefined;
  profileName: string;
  account: Account;
  start?: RevealStart | undefined;
  still: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const { service, account } = props;
  const { step, submit } = useSecretReveal({
    reveal: service && ((password) => service.revealSecret(account.id, password)),
    onExpired: service?.onRevealExpired,
    start: props.start,
    onHidden: props.onClose,
  });
  const [password, setPassword] = useState("");
  useReadyHold(props.start !== undefined && step.kind !== "shown");
  const shown = step.kind === "shown";
  const close = (
    <Button key="close" kind="ghost" onClick={props.onClose}>
      {t(shown ? "common.button.close" : "common.button.cancel")}
    </Button>
  );
  const common = {
    open: true,
    onOpenChange: (open: boolean) => (open ? undefined : props.onClose()),
    autoFocus: !props.still,
    icon: "lock" as const,
    title: t("pr.reveal.title"),
  };
  if (step.kind === "shown") {
    const copy = (
      <Button
        key="copy"
        kind="primary"
        icon="copy"
        onClick={() => void navigator.clipboard?.writeText(step.value)}
      >
        {t("common.button.copy")}
      </Button>
    );
    const rows = [
      { key: t("pr.col.profile"), value: props.profileName },
      { key: t("pr.acc.col.service"), value: t(accountKindKey(account.kind)) },
      { key: t("pr.acc.col.login"), value: account.login },
    ];
    return (
      <Dialog {...common} body={t("pr.reveal.shown", { s: step.left })} footer={[close, copy]}>
        <SumBox rows={rows} />
        <Drain seconds={step.total} />
        <KeyBox value={step.value} />
      </Dialog>
    );
  }
  const show = (
    <Button key="show" kind="primary" type="submit" form={FORM} loading={step.busy}>
      {t("pr.reveal.action")}
    </Button>
  );
  return (
    <Dialog {...common} body={t("pr.reveal.body")} footer={[close, show]}>
      <form
        id={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(password);
        }}
      >
        <PasswordField
          id="secret-reveal-password"
          label={t("access.unlock.field")}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={step.error === "password" ? t("access.unlock.error") : undefined}
        />
      </form>
      {step.error === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
