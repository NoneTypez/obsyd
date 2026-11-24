import { formatUsdRaw, shortAddress } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { CHAIN_ORDER, chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import styles from "./Profile.module.css";

type Wallet = ProfilePage["wallets"][number];

function NetworkCell(props: { chain: string }) {
  const chain = chainOf(props.chain);
  return (
    <span className={cls(styles.cell)}>
      {chain.logo ? <Logo name={chain.logo} label={chain.label} /> : null}
      <span>{chain.label}</span>
    </span>
  );
}

function WalletRow(props: { wallet: Wallet }) {
  const { t, lang } = useT();
  const { wallet } = props;
  const copy = () => void navigator.clipboard?.writeText(wallet.address);
  return (
    <tr>
      <td>
        <NetworkCell chain={wallet.chain} />
      </td>
      <td>
        <span className={cls(styles.cell, styles.mono, styles.muted)}>
          {shortAddress(wallet.address)}
          <Button
            kind="ghost"
            size="sm"
            iconOnly
            icon="copy"
            aria-label={t("pr.wallet.copy")}
            onClick={copy}
          />
        </span>
      </td>
      <td className={cls(styles.right)}>
        {wallet.usd ? formatUsdRaw(lang, wallet.usd.raw, wallet.usd.decimals) : t("lg.none")}
      </td>
      <td />
    </tr>
  );
}

/** A network without a wallet of this profile; «Assign from pool» comes with its task (W05 from a profile). */
function MissingRow(props: { chain: string }) {
  const { t } = useT();
  return (
    <tr className={cls(styles.missing)}>
      <td>
        <NetworkCell chain={props.chain} />
      </td>
      <td>{t("pr.wallet.none")}</td>
      <td />
      <td className={cls(styles.right)}>
        <Button size="sm">{t("pr.wallet.assign")}</Button>
      </td>
    </tr>
  );
}

/** «Overview»: a row per network kind, in the order of the networks: its wallet (one per network, W05) or none. */
export function OverviewTab(props: { page: ProfilePage }) {
  const { t } = useT();
  const byChain = new Map(props.page.wallets.map((wallet) => [wallet.chain, wallet]));
  const extra = props.page.wallets.filter((wallet) => !CHAIN_ORDER.includes(wallet.chain));
  const chains = [...CHAIN_ORDER, ...extra.map((wallet) => wallet.chain)];
  return (
    <table className={cls(styles.table)} aria-label={t("pr.tab.overview")}>
      <thead>
        <tr>
          <th>{t("pr.wallet.network")}</th>
          <th>{t("pr.wallet.address")}</th>
          <th className={cls(styles.right)}>{t("pr.wallet.value")}</th>
          <th className={cls(styles.menuCol)} />
        </tr>
      </thead>
      <tbody>
        {chains.map((chain) => {
          const wallet = byChain.get(chain);
          return wallet ? (
            <WalletRow key={chain} wallet={wallet} />
          ) : (
            <MissingRow key={chain} chain={chain} />
          );
        })}
      </tbody>
    </table>
  );
}
