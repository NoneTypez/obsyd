import { useT } from "../../../../core/i18n/I18nProvider";
import type { PanelToken } from "../../../../core/wallets-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { DropdownMenu, type MenuEntry } from "../../../../ui/Menu";
import styles from "./Tokens.module.css";

/**
 * The «⋯» of a found token's row (W11, ADR 0103): hide it, or give a token the person showed back to the spam
 * rule. The native coin and the listed tokens have none.
 */
export function TokenMenu(props: {
  row: PanelToken;
  open?: boolean;
  onChoose: (network: string, token: string, hidden: boolean | null) => void;
}) {
  const { t } = useT();
  const { found, network } = props.row;
  if (!found) return null;
  const items: MenuEntry[] = [
    {
      label: t("wl.tok.hide"),
      icon: "eye-off",
      onSelect: () => props.onChoose(network, found.token, true),
    },
  ];
  if (found.shownByYou) {
    items.push({
      label: t("wl.tok.auto"),
      icon: "refresh",
      onSelect: () => props.onChoose(network, found.token, null),
    });
  }
  return (
    <span className={cls(styles.more)}>
      <DropdownMenu
        items={items}
        align="start"
        {...(props.open ? { defaultOpen: true } : {})}
        trigger={
          <Button
            kind="ghost"
            size="sm"
            iconOnly
            icon="more"
            aria-label={t("wl.tok.menu", { name: props.row.asset })}
          />
        }
      />
    </span>
  );
}
