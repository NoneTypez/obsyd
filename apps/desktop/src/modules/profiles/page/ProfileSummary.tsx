import { formatUsdRaw } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { ProxyStatus, Wallets } from "../parts";
import styles from "./Profile.module.css";
import type { SummaryLoad } from "./use-profile-page";

/** The head of the card: the total value, the group, the networks of its wallets and the proxy (PR-02). It is the
 * profile's row of the list, so it stands while the tabs load or fail; before it is read the band stays empty. */
export function ProfileSummary(props: { load: SummaryLoad }) {
  const { t, lang } = useT();
  if (props.load.kind !== "ready") return <div className={cls(styles.sum)} />;
  const { row, group } = props.load.data;
  return (
    <div className={cls(styles.sum)}>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("pr.total")}</span>
        <strong className={cls(styles.big)}>
          {row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : t("lg.none")}
        </strong>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("pr.col.group")}</span>
        <strong>{group ?? t("pr.groups.none")}</strong>
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("pr.col.wallets")}</span>
        <Wallets chains={row.chains} slots={row.chains.length} />
      </div>
      <div className={cls(styles.stat)}>
        <span className={cls(styles.muted)}>{t("pr.col.proxy")}</span>
        <ProxyStatus state={row.proxy} />
      </div>
    </div>
  );
}
