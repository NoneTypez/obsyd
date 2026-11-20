import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletRow } from "../../../core/wallets-service";
import { cls } from "../../../ui/cls";
import { shortAddress } from "../wallets-view";
import styles from "./Manage.module.css";

// A dialog names at most three wallets; more end with «…» (Q59).
const NAMED = 3;

/** The one line of the catalog for a refusal of the core that is not about the rule. */
export function Failed() {
  const { t } = useT();
  return <p className={cls(styles.failed)}>{t("wl.error.text")}</p>;
}

/** The wallet as a dialog names it: its label, or its short address while it has none. */
export function nameOf(row: WalletRow): string {
  return row.label || shortAddress(row.address);
}

/** The wallets a dialog acts on, by name, in the order of the list: «Pool 0412», «A, B, C…». */
export function namesOf(rows: readonly WalletRow[], walletIds: readonly string[]): string {
  const ids = new Set(walletIds);
  const names = rows.filter((row) => ids.has(row.id)).map(nameOf);
  const shown = names.slice(0, NAMED).join(", ");
  return names.length > NAMED ? `${shown}…` : shown;
}
