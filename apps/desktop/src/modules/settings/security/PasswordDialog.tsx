import { useId } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { VaultService } from "../../../core/services";
import type { SecurityTyped } from "../../../core/stub/stub-settings";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import { PasswordField } from "../../../ui/PasswordField";
import { PasswordRules } from "../../../ui/PasswordRules";
import styles from "./Security.module.css";
import { usePasswordChange } from "./use-password-change";

interface Props {
  vault: VaultService;
  typed: SecurityTyped;
  /** A reference state opens with the wrong current password already refused. */
  wrong: boolean;
  autoFocus: boolean;
  onClose: () => void;
}

/**
 * «Change password» (ST-07): the current password, a new one by the sign-up rules and its repeat. The core checks the
 * current one; a wrong one is said under its field, anything else in one line. A success closes the dialog.
 */
export function PasswordDialog(props: Props) {
  const { t } = useT();
  const id = useId();
  const form = usePasswordChange(props.vault, props.typed, props.wrong, props.onClose);
  const field = (name: "current" | "next" | "repeat") => ({
    id: `${id}-${name}`,
    value: form.values[name],
    disabled: form.busy,
    onChange: (event: { target: { value: string } }) => form.edit(name, event.target.value),
  });
  const wrong = form.refused === "wrong";
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !form.busy && props.onClose()}
      size="md"
      icon="lock"
      title={t("st.pw.title")}
      body={t("st.pw.body")}
      autoFocus={props.autoFocus}
      footer={<Footer id={id} busy={form.busy} ready={form.ready} onCancel={props.onClose} />}
    >
      <form
        id={id}
        className={cls(styles.form)}
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <PasswordField
          label={t("st.pw.current")}
          {...field("current")}
          invalid={wrong}
          error={wrong ? t("st.err.password") : undefined}
        />
        <PasswordField label={t("st.pw.new")} {...field("next")} />
        <PasswordRules password={form.values.next} />
        <PasswordField label={t("access.password.repeat")} {...field("repeat")} />
        {form.refused === "other" ? <Banner tone="bad">{t("st.error.text")}</Banner> : null}
      </form>
    </Dialog>
  );
}

function Footer(props: { id: string; busy: boolean; ready: boolean; onCancel: () => void }) {
  const { t } = useT();
  return (
    <>
      <Button kind="ghost" onClick={props.onCancel} disabled={props.busy}>
        {t("common.button.cancel")}
      </Button>
      <Button
        kind="primary"
        type="submit"
        form={props.id}
        disabled={!props.ready}
        loading={props.busy}
      >
        {t("st.sec.pw.action")}
      </Button>
    </>
  );
}
