import type { DepositRow } from "../../../../core/deposits-service";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Banner } from "../../../../ui/Banner";
import { Button } from "../../../../ui/Button";
import { chainOf } from "../../../../ui/brand/chains";
import { Logo } from "../../../../ui/brand/Logo";
import { cls } from "../../../../ui/cls";
import { Drawer } from "../../../../ui/Drawer";
import { EmptyState } from "../../../../ui/EmptyState";
import { walletName } from "./addresses-view";
import styles from "./Files.module.css";

/**
 * «Wallets without an address» (EX-07): every wallet bound to the exchange still waiting; they are skipped in
 * deposits and a shared address is never used instead. «Set address» opens the dialog on the wallet.
 */
export function SkippedDrawer(props: {
  rows: DepositRow[];
  still?: boolean;
  onClose: () => void;
  onSet: (row: DepositRow) => void;
}) {
  const { t, plural } = useT();
  const { rows } = props;
  return (
    <Drawer
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      title={t("ex.skip.title")}
      subtitle={
        rows.length > 0 ? (
          <p className={cls(styles.muted)}>{plural("ex.skip.count", rows.length)}</p>
        ) : undefined
      }
      top={<Banner>{t("ex.skip.note")}</Banner>}
    >
      {rows.length === 0 ? (
        <EmptyState center icon="check" title={t("ex.skip.empty")} />
      ) : (
        <ul className={cls(styles.rejects, styles.tall)}>
          {rows.map((row) => {
            const chain = chainOf(row.chain);
            return (
              <li key={row.id} className={cls(styles.reject)}>
                <span className={cls(styles.wallet)}>
                  {chain.logo ? <Logo name={chain.logo} /> : null}
                  <span className={cls(styles.walletName)}>{walletName(row)}</span>
                </span>
                <Button kind="ghost" size="sm" onClick={() => props.onSet(row)}>
                  {t("ex.addr.set")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
