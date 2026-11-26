import { useId, useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../../core/profiles-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { PasswordField } from "../../../../ui/PasswordField";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { TextField } from "../../../../ui/TextField";
import styles from "../../dialogs/Dialogs.module.css";
import { Failed } from "../../dialogs/Failed";
import { useChange } from "../../dialogs/use-change";
import { accountKindKey } from "../profile-route";
import {
  type Account,
  type AccountFields,
  isLoginRefusal,
  KEPT_MASK,
  SERVICES,
  secretOf,
  startFields,
} from "./account-form";

function Fields(props: {
  fields: AccountFields;
  set: (next: Partial<AccountFields>) => void;
  loginError: boolean;
  stored: boolean;
}) {
  const { t } = useT();
  const id = useId();
  const { fields, set } = props;
  const options = SERVICES.map((kind) => ({ value: kind, label: t(accountKindKey(kind)) }));
  return (
    <div className={cls(styles.form)}>
      <SelectMenu
        id={`${id}-kind`}
        label={t("pr.acc.col.service")}
        value={fields.kind}
        options={options}
        onChange={(kind) => set({ kind })}
      />
      <TextField
        id={`${id}-login`}
        label={t("pr.acc.col.login")}
        mono
        invalid={props.loginError}
        value={fields.login}
        onChange={(event) => set({ login: event.target.value })}
      />
      <PasswordField
        id={`${id}-secret`}
        label={t("pr.acc.col.secret")}
        hint={t("pr.accdlg.hint")}
        value={fields.kept ? KEPT_MASK : fields.secret}
        onFocus={() => fields.kept && set({ kept: false })}
        onBlur={() => !fields.secret && props.stored && set({ kept: true })}
        onChange={(event) => set({ secret: event.target.value, kept: false })}
      />
    </div>
  );
}

/**
 * «Add account» and «Edit account» (PR-07, P04): service, login and the password or token. The secret goes to the
 * core once and never comes back here; an edit shows dots for the stored one and keeps it unless a new one is
 * typed. An empty or repeated login marks the field (Q89).
 */
export function AccountDialog(props: {
  service: ProfilesService | undefined;
  profileId: string;
  account?: Account | undefined;
  still: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { account } = props;
  const [fields, setFields] = useState(() => startFields(account));
  const [loginError, setLoginError] = useState(false);
  const change = useChange();
  const set = (next: Partial<AccountFields>) => {
    setFields((old) => ({ ...old, ...next }));
    if (next.login !== undefined) setLoginError(false);
  };
  const save = () => {
    const { service } = props;
    if (!fields.login.trim()) return setLoginError(true);
    if (!service) return;
    const common = { kind: fields.kind, login: fields.login, secret: secretOf(fields) };
    const request = account
      ? () => service.updateAccount({ accountId: account.id, ...common })
      : () => service.addAccount({ profileId: props.profileId, ...common });
    const marked = (error: unknown) => isLoginRefusal(error) && setLoginError(true) === undefined;
    void change.run(request, props.onDone, marked);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={!props.still}
      icon="key"
      title={t(account ? "pr.accdlg.edit.title" : "pr.accdlg.add.title")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="save" kind="primary" loading={change.status === "busy"} onClick={save}>
          {t("pr.accdlg.save")}
        </Button>,
      ]}
    >
      <Fields fields={fields} set={set} loginError={loginError} stored={account?.stored === true} />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
