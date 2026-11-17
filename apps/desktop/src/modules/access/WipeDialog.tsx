import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { TypedConfirmDialog } from "../../ui/TypedConfirmDialog";

/**
 * The reset of the vault (ADR 0031): a heavy confirmation, the destructive button opens only with the exact word.
 * The word comes from the string catalog (so it is the Russian word in Russian); the core only refuses an open vault.
 */
export function WipeDialog(props: { trigger?: ReactNode; defaultOpen?: boolean; typed?: boolean }) {
  const { t } = useT();
  const navigate = useNavigate();
  const vault = useService("vault");
  const word = t("access.wipe.word");

  const wipe = () => {
    vault
      ?.wipe()
      .then(() => navigate("/access/welcome", { replace: true }))
      .catch(() => undefined);
  };

  return (
    <TypedConfirmDialog
      {...(props.trigger === undefined ? {} : { trigger: props.trigger })}
      {...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen })}
      // The reference shows the dialog opened by itself, with no focus ring on the field.
      autoFocus={props.defaultOpen ? false : true}
      title={t("access.wipe.title")}
      body={t("access.wipe.body")}
      prompt={t("access.wipe.prompt")}
      expected={word}
      action={t("access.wipe.action")}
      initialValue={props.typed ? word : ""}
      onConfirm={wipe}
    />
  );
}
