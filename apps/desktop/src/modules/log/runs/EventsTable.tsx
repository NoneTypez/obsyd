import { formatDateTime, formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { LogLine } from "../../../core/log-service";
import { cls } from "../../../ui/cls";
import { Icon } from "../../../ui/Icon";
import { Pill } from "../../../ui/Pill";
import { Table } from "../../../ui/table/Table";
import type { TableColumn } from "../../../ui/table/types";
import styles from "../Log.module.css";
import { levelPill, messageOf, runName } from "./events-view";

/** The time header: the order the core reads in, a click turns it (prototype `.lg__sort`). */
function SortTime(props: { oldestFirst: boolean; onToggle: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      className={cls(styles.sort)}
      data-dir={props.oldestFirst ? "asc" : "desc"}
      aria-label={t(props.oldestFirst ? "lg.sort.asc" : "lg.sort.desc")}
      onClick={props.onToggle}
    >
      {t("lg.col.time")}
      <Icon name="chevron-down" size="sm" />
    </button>
  );
}

function useColumns(
  oldestFirst: boolean,
  onToggle: () => void,
  onOpen: (line: LogLine) => void,
): TableColumn<LogLine>[] {
  const { t, lang } = useT();
  const text = (line: LogLine) => messageOf(line, t, lang);
  return [
    {
      id: "new",
      header: t("lg.col.new"),
      head: { content: <span className={cls(styles.hidden)}>{t("lg.col.new")}</span> },
      width: "8%",
      cell: (line) => (line.unread ? <Pill icon="info">{t("lg.new")}</Pill> : null),
    },
    {
      id: "time",
      header: t("lg.col.time"),
      head: {
        content: <SortTime oldestFirst={oldestFirst} onToggle={onToggle} />,
        sort: oldestFirst ? "ascending" : "descending",
      },
      width: "13%",
      cell: (line) => <span className={cls(styles.time)}>{formatDateTime(lang, line.at)}</span>,
    },
    {
      id: "run",
      header: t("lg.col.run"),
      width: "19%",
      cell: (line) => (
        <span
          className={cls(styles.ellipsis, !line.run && styles.muted)}
          title={runName(line.run, t)}
        >
          {runName(line.run, t)}
        </span>
      ),
    },
    {
      id: "level",
      header: t("lg.col.level"),
      width: "14%",
      cell: (line) => <Pill {...levelPill(line.level)}>{t(`rn.lvl.${line.level}`)}</Pill>,
    },
    {
      id: "step",
      header: t("lg.col.step"),
      width: "8%",
      cell: (line) => (
        <span className={cls(styles.ellipsis, styles.step)}>{line.step || t("lg.none")}</span>
      ),
    },
    {
      id: "message",
      header: t("lg.col.message"),
      // The message opens the line's details (LG-03, L02).
      cell: (line) => (
        <button
          type="button"
          className={cls(styles.message)}
          aria-label={t("lg.row.open")}
          data-event={line.seq}
          onClick={() => onOpen(line)}
        >
          <span className={cls(styles.ellipsis)} title={text(line)}>
            {text(line)}
          </span>
        </button>
      ),
    },
  ];
}

/** The lines of the «Runs» tab in the order shown; what follows them (the count, «Load more») under the rows. */
export function EventsTable(props: {
  lines: LogLine[];
  oldestFirst: boolean;
  onToggle: () => void;
  onOpen: (line: LogLine) => void;
  after?: React.ReactNode;
}) {
  const { t, lang } = useT();
  const columns = useColumns(props.oldestFirst, props.onToggle, props.onOpen);
  return (
    <Table
      aria-label={t("lg.tab.runs")}
      layout="fixed"
      columns={columns}
      rows={props.lines}
      getRowId={(line) => String(line.seq)}
      after={props.after}
      labels={{
        selectAll: "",
        row: () => "",
        menu: t("common.button.more"),
        selection: t("common.selection"),
        selected: (count) => formatNumber(lang, count),
      }}
    />
  );
}
