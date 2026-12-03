import { useId } from "react";
import type { DashboardOverview } from "../../../core/dashboard-service";
import { formatUsdRaw, shortAddress } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { Skeletons } from "../../../ui/Skeleton";
import shared from "../Dashboard.module.css";
import type { Read } from "../use-dashboard-data";
import styles from "./Top.module.css";

const SKELETON = ["100%", "100%", "100%", "100%", "100%"];

/** «Top wallets» (DB-01): the most valuable wallets with their network, address and exact value, largest first. */
export function TopWallets(props: { overview: Read<DashboardOverview>; onRetry: () => void }) {
  const { t, lang } = useT();
  const caption = useId();
  if (props.overview.kind === "loading") return <Skeletons widths={SKELETON} />;
  if (props.overview.kind === "error") {
    return <ErrorState title={t("dash.error.title")} onRetry={props.onRetry} />;
  }
  return (
    <table className={cls(styles.tbl)} aria-labelledby={caption}>
      <thead>
        <tr>
          <th id={caption}>{t("dash.top.col.wallet")}</th>
          <th className={cls(shared.colAddr)}>{t("dash.top.col.address")}</th>
          <th className={cls(styles.right)}>{t("dash.top.col.value")}</th>
        </tr>
      </thead>
      <tbody>
        {props.overview.value.top.map((wallet) => {
          const logo = chainOf(wallet.chain).logo;
          return (
            <tr key={wallet.id}>
              <td className={cls(styles.name)}>
                <span className={cls(styles.cell)}>
                  {logo ? <Logo name={logo} /> : null}
                  <span className={cls(styles.cellText)}>
                    <span className={cls(styles.ellipsis)}>
                      {wallet.label || shortAddress(wallet.address)}
                    </span>
                  </span>
                </span>
              </td>
              <td className={cls(shared.colAddr, styles.addr)} title={wallet.address}>
                {shortAddress(wallet.address)}
              </td>
              <td className={cls(styles.right)}>
                {wallet.usd
                  ? formatUsdRaw(lang, wallet.usd.raw, wallet.usd.decimals)
                  : t("lg.none")}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
