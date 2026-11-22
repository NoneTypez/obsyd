import { useNavigate } from "react-router";
import type { ExchangeList } from "../../core/exchanges-service";
import { formatNumber, formatTime, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import { DropdownMenu } from "../../ui/Menu";
import { cardPath } from "./card/card-route";
import type { CardEntry } from "./card/use-card-overlays";
import { Status } from "./ExchangeStatus";
import styles from "./Exchanges.module.css";
import { type ExchangeView, exchangeViews } from "./exchanges-view";

/** «⋯» of a connected exchange: open and change keys lead to its card (E03); refresh comes with E04 (Q74). */
function RowMenu(props: { view: ExchangeView; open: boolean; onDisconnect: () => void }) {
  const { t } = useT();
  const navigate = useNavigate();
  const card = cardPath(props.view.info.id);
  const items = [
    { label: t("ex.menu.open"), icon: "exchanges" as const, onSelect: () => navigate(card) },
    { label: t("ex.menu.refresh"), icon: "refresh" as const },
    {
      label: t("ex.menu.edit"),
      icon: "key" as const,
      onSelect: () => navigate(card, { state: { edit: "main" } satisfies CardEntry }),
    },
    "separator" as const,
    {
      label: t("ex.menu.disconnect"),
      icon: "trash" as const,
      danger: true,
      onSelect: props.onDisconnect,
    },
  ];
  const trigger = (
    <Button kind="ghost" size="sm" iconOnly icon="more" aria-label={t("common.button.more")} />
  );
  return <DropdownMenu trigger={trigger} items={items} defaultOpen={props.open} />;
}

function Row(props: {
  view: ExchangeView;
  total: number;
  menuOpen: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const { info, row } = props.view;
  const none = <span className={cls(styles.muted)}>{t("lg.none")}</span>;
  const name = row ? (
    <button
      type="button"
      className={cls(styles.rowlink)}
      onClick={() => navigate(cardPath(info.id))}
    >
      <span className={cls(styles.ellipsis)}>{info.name}</span>
    </button>
  ) : (
    <span>{info.name}</span>
  );
  const coverage = row
    ? t("ex.coverage", {
        done: formatNumber(lang, row.withAddress),
        total: formatNumber(lang, props.total),
      })
    : null;
  return (
    <tr>
      <td>
        <span className={cls(styles.cell)}>
          <Logo name={info.id} />
          {name}
        </span>
      </td>
      <td>
        <Status status={props.view.status} />
      </td>
      <td className={cls(styles.end)}>{row ? formatNumber(lang, row.accounts) : none}</td>
      <td className={cls(styles.end)}>{coverage ?? none}</td>
      <td className={cls(styles.end)}>
        {row?.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : none}
      </td>
      <td className={cls(styles.upd, styles.muted)}>
        {row?.updatedAt ? formatTime(lang, row.updatedAt) : null}
      </td>
      <td className={cls(styles.end)}>
        {row ? (
          <RowMenu view={props.view} open={props.menuOpen} onDisconnect={props.onDisconnect} />
        ) : (
          <Button size="sm" onClick={props.onConnect}>
            {t("ex.action.connect")}
          </Button>
        )}
      </td>
    </tr>
  );
}

/** The eight exchanges and the own-adapter row (EX-01); the adapters come with E09 (Q74). */
export function ExchangesTable(props: {
  list: ExchangeList;
  onConnect: (id: string) => void;
  onDisconnect: (id: string) => void;
  menuOpen?: string | undefined;
}) {
  const { t } = useT();
  return (
    <table className={cls(styles.table)} aria-label={t("shell.nav.exchanges")}>
      <thead>
        <tr>
          <th>{t("ex.col.exchange")}</th>
          <th>{t("ex.col.status")}</th>
          <th className={cls(styles.end)}>{t("ex.col.accounts")}</th>
          <th className={cls(styles.end)}>{t("ex.col.coverage")}</th>
          <th className={cls(styles.end)}>{t("ex.col.balance")}</th>
          <th className={cls(styles.upd)}>{t("ex.col.updated")}</th>
          <th className={cls(styles.menuCol)} />
        </tr>
      </thead>
      <tbody>
        {exchangeViews(props.list.rows).map((view) => (
          <Row
            key={view.info.id}
            view={view}
            total={props.list.walletCount}
            menuOpen={props.menuOpen === view.info.id}
            onConnect={() => props.onConnect(view.info.id)}
            onDisconnect={() => props.onDisconnect(view.info.id)}
          />
        ))}
        <tr className={cls(styles.missing)}>
          <td colSpan={7}>
            <button type="button" className={cls(styles.rowlink)}>
              <span className={cls(styles.cell)}>
                <span className={cls(styles.mono)} aria-hidden="true">
                  <Icon name="plugins" size="sm" />
                </span>
                <span>{t("ex.custom")}</span>
              </span>
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
