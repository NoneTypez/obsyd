import * as Radix from "@radix-ui/react-popover";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import floating from "../../../ui/Floating.module.css";
import { useFloatingGaps } from "../../../ui/placement";
import styles from "../Dashboard.module.css";

/**
 * «How the total is counted» (DB-02): balances times cached rates, when they were updated, and how many wallets
 * hold a token without a price, which the total leaves out.
 */
export function BalanceInfo(props: {
  time: string;
  unpriced: number;
  defaultOpen?: boolean | undefined;
}) {
  const { t, plural } = useT();
  const { gap, edge } = useFloatingGaps();
  const title = t("dash.info.title");
  return (
    <Radix.Root {...(props.defaultOpen ? { defaultOpen: true } : {})}>
      <Radix.Trigger asChild>
        <Button kind="ghost" iconOnly icon="info" aria-label={t("dash.balance.info")} />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          side="bottom"
          align="end"
          sideOffset={gap}
          collisionPadding={edge}
          aria-label={title}
          className={cls(floating.surface, styles.popover)}
        >
          <p className={cls(styles.popoverTitle)}>{title}</p>
          <p className={cls(styles.muted)}>{t("dash.info.body", { time: props.time })}</p>
          <p>{plural("dash.info.missing", props.unpriced)}</p>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
