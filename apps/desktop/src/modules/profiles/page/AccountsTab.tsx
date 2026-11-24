import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { EmptyState } from "../../../ui/EmptyState";
import { Icon, type IconName } from "../../../ui/Icon";
import styles from "./Profile.module.css";
import { accountKindKey } from "./profile-route";

type Account = ProfilePage["accounts"][number];

// The icon of each account kind, as the reference draws it.
const KIND_ICON: Record<string, IconName> = {
  twitter: "at",
  discord: "message",
  telegram: "send",
  github: "code",
  email: "mail",
  phone: "phone",
};

/** The secret cell: dots and «In the vault» with «Show» (P04), or nothing stored. */
function SecretCell(props: { stored: boolean }) {
  const { t } = useT();
  if (!props.stored) return <span className={cls(styles.muted)}>{t("lg.none")}</span>;
  return (
    <span className={cls(styles.cell)}>
      <span className={cls(styles.mono, styles.muted)}>••••••••••</span>
      <span className={cls(styles.muted)}>{t("pr.acc.stored")}</span>
      <Button kind="ghost" size="sm">
        {t("pr.acc.show")}
      </Button>
    </span>
  );
}

function AccountRow(props: { account: Account }) {
  const { t } = useT();
  const { account } = props;
  return (
    <tr>
      <td>
        <span className={cls(styles.cell)}>
          <Icon name={KIND_ICON[account.kind] ?? "link"} />
          <span>{t(accountKindKey(account.kind))}</span>
        </span>
      </td>
      <td className={cls(styles.mono)}>
        <span className={cls(styles.ellipsis)}>{account.login}</span>
      </td>
      <td>
        <SecretCell stored={account.stored} />
      </td>
      <td className={cls(styles.right)}>
        <span className={cls(styles.cell)}>
          <Button kind="ghost" size="sm" iconOnly icon="edit" aria-label={t("pr.acc.edit")} />
          <Button kind="ghost" size="sm" iconOnly icon="trash" aria-label={t("pr.acc.remove")} />
        </span>
      </td>
    </tr>
  );
}

/** «Accounts»: the services the profile logs in to; adding, changing, showing and removing come with P04. */
export function AccountsTab(props: { page: ProfilePage }) {
  const { t } = useT();
  if (props.page.accounts.length === 0) {
    const add = (
      <Button kind="primary" icon="plus">
        {t("pr.acc.add")}
      </Button>
    );
    return (
      <EmptyState
        center
        icon="key"
        title={t("pr.acc.empty.title")}
        text={t("pr.acc.empty.text")}
        action={add}
      />
    );
  }
  return (
    <table className={cls(styles.table)} aria-label={t("pr.tab.accounts")}>
      <thead>
        <tr>
          <th>{t("pr.acc.col.service")}</th>
          <th>{t("pr.acc.col.login")}</th>
          <th>{t("pr.acc.col.secret")}</th>
          <th className={cls(styles.menuCol)} />
        </tr>
      </thead>
      <tbody>
        {props.page.accounts.map((account) => (
          <AccountRow key={`${account.kind}:${account.login}`} account={account} />
        ))}
      </tbody>
    </table>
  );
}
