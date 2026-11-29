import { useNavigate } from "react-router";
import type { ExchangeList } from "../../core/exchanges-service";
import { formatNumber, formatTime, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import { cardPath } from "./card/card-route";
import { ExchangeMark } from "./ExchangeMark";
import { Status } from "./ExchangeStatus";
import styles from "./Exchanges.module.css";
import { type ExchangeView, listViews } from "./exchanges-view";
import { RowMenu } from "./RowMenu";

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
          <ExchangeMark info={info} />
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

/** «Own exchange»: the exchange adapters of the plugins screen, where an adapter is installed (E09b). */
function OwnExchangeRow() {
  const { t } = useT();
  const navigate = useNavigate();
  return (
    <tr className={cls(styles.missing)}>
      <td colSpan={7}>
        <button
          type="button"
          className={cls(styles.rowlink)}
          onClick={() => navigate("/plugins", { state: { tab: "adapters" } })}
        >
          <span className={cls(styles.cell)}>
            <span className={cls(styles.mono)} aria-hidden="true">
              <Icon name="plugins" size="sm" />
            </span>
            <span>{t("ex.custom")}</span>
          </span>
        </button>
      </td>
    </tr>
  );
}

/** The eight exchanges, the own exchanges of the installed adapters (E09b) and the own-adapter row (EX-01). */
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
        {listViews(props.list).map((view) => (
          <Row
            key={view.info.id}
            view={view}
            total={props.list.walletCount}
            menuOpen={props.menuOpen === view.info.id}
            onConnect={() => props.onConnect(view.info.id)}
            onDisconnect={() => props.onDisconnect(view.info.id)}
          />
        ))}
        <OwnExchangeRow />
      </tbody>
    </table>
  );
}
