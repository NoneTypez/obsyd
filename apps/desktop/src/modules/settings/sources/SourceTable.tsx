import { formatNumber, formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { SourceDetail, SourceDetails } from "../../../core/settings-service";
import { chainOf } from "../../../ui/brand/chains";
import { exchangeLogo } from "../../../ui/brand/exchanges";
import { Logo, type LogoName } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { Meter } from "../../../ui/Meter";
import { SourceState } from "../SettingsParts";
import table from "../SettingsTable.module.css";
import styles from "./Sources.module.css";
import { groupCount, rowView } from "./sources-view";

type Group = "networks" | "exchanges" | "rates";

function logoOf(group: Group, row: SourceDetail): LogoName | undefined {
  if (group === "networks" && row.network !== null) {
    return chainOf(row.network.startsWith("evm:") ? "evm" : row.network).logo;
  }
  return group === "exchanges" ? exchangeLogo(row.name.toLowerCase()) : undefined;
}

function Row(props: { group: Group; row: SourceDetail; offline: boolean }) {
  const { t, lang } = useT();
  const view = rowView(props.row, props.offline);
  const name = props.group === "rates" ? t("st.src.rates") : props.row.name;
  const logo = logoOf(props.group, props.row);
  const limit = view.limit && {
    text: t("st.src.limit", {
      used: formatNumber(lang, view.limit.used),
      limit: formatNumber(lang, view.limit.limit),
    }),
    percent: view.limit.percent,
  };
  return (
    <tr>
      <td>
        <span className={cls(table.cell)}>
          {logo ? <Logo name={logo} /> : null}
          <span className={cls(table.ellipsis)} title={name}>
            {name}
          </span>
        </span>
      </td>
      <td>
        <span className={cls(styles.stat)}>
          <SourceState state={view.state} label={t(view.label)} />
          {view.reason ? (
            <span className={cls(table.ellipsis, table.muted, table.small)}>{t(view.reason)}</span>
          ) : null}
        </span>
      </td>
      <td className={cls(table.mono, table.muted)}>
        {view.replyMs === null ? t("lg.none") : t("st.net.reply", { ms: view.replyMs })}
      </td>
      <td className={cls(table.mono, table.muted)}>
        {view.lastOk === null ? t("lg.none") : formatTime(lang, view.lastOk)}
      </td>
      <td>
        {limit ? (
          <span className={cls(styles.limit)}>
            <span className={cls(table.muted)}>{limit.text}</span>
            <Meter value={limit.percent} label={limit.text} />
          </span>
        ) : (
          <span className={cls(table.muted)}>{t("lg.none")}</span>
        )}
      </td>
    </tr>
  );
}

function GroupRows(props: { group: Group; rows: SourceDetail[]; offline: boolean }) {
  const { t } = useT();
  const count = props.group === "rates" ? null : groupCount(props.rows, props.offline);
  return (
    <tbody>
      <tr className={cls(styles.grouprow)}>
        <td colSpan={5}>
          <span className={cls(styles.groupTitle)}>{t(`st.src.group.${props.group}`)}</span>{" "}
          {count ? (
            <span className={cls(table.muted)}>{t("shell.net.popover.count", count)}</span>
          ) : null}
        </td>
      </tr>
      {props.rows.map((row) => (
        <Row key={row.name} group={props.group} row={row} offline={props.offline} />
      ))}
    </tbody>
  );
}

/** The data sources (ST-03): networks, exchanges and rates with state, reply, last answer and requests a minute. */
export function SourceTable(props: { details: SourceDetails }) {
  const { t } = useT();
  const { details } = props;
  const offline = details.connection === "off";
  return (
    <table className={cls(table.table)} aria-label={t("st.sec.sources")}>
      <colgroup>
        <col className={cls(styles.src)} />
        <col className={cls(styles.sst)} />
        <col className={cls(styles.rep)} />
        <col className={cls(styles.lst)} />
        <col className={cls(styles.lim)} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t("st.src.col.source")}</th>
          <th scope="col">{t("st.src.col.status")}</th>
          <th scope="col">{t("st.src.col.reply")}</th>
          <th scope="col">{t("st.src.col.last")}</th>
          <th scope="col">{t("st.src.col.limit")}</th>
        </tr>
      </thead>
      <GroupRows group="networks" rows={details.networks} offline={offline} />
      {details.exchanges.length > 0 ? (
        <GroupRows group="exchanges" rows={details.exchanges} offline={offline} />
      ) : null}
      {details.rates.length > 0 ? (
        <GroupRows group="rates" rows={details.rates} offline={offline} />
      ) : null}
    </table>
  );
}
