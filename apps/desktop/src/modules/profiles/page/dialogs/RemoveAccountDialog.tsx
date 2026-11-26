import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProfilesService } from "../../../../core/profiles-service";
import { Button } from "../../../../ui/Button";
import { Dialog } from "../../../../ui/Dialog";
import { SumBox } from "../../../../ui/Reveal";
import { Failed } from "../../dialogs/Failed";
import { useChange } from "../../dialogs/use-change";
import { accountKindKey } from "../profile-route";
import type { Account } from "./account-form";

/**
 * «Remove» of an account (P04): the account and its password or token go for good, so the row asks once. The
 * catalog has no words of its own for this question yet; it names the action and the account (Q89).
 */
export function RemoveAccountDialog(props: {
  service: ProfilesService | undefined;
  account: Account;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { account, service } = props;
  const change = useChange();
  const remove = () => {
    if (service) void change.run(() => service.removeAccount(account.id), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      tone="danger"
      icon="trash"
      title={t("pr.acc.remove")}
      body=""
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="remove" kind="danger" loading={change.status === "busy"} onClick={remove}>
          {t("pr.acc.remove")}
        </Button>,
      ]}
    >
      <SumBox
        rows={[
          { key: t("pr.acc.col.service"), value: t(accountKindKey(account.kind)) },
          { key: t("pr.acc.col.login"), value: account.login },
        ]}
      />
      {change.status === "failed" ? <Failed /> : null}
    </Dialog>
  );
}
