import { useMemo } from "react";
import { useNavigate } from "react-router";
import { formatDate, formatDuration, formatTime } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { usdSortKey } from "../../core/money";
import type { RunRow } from "../../core/runs-service";
import { cls } from "../../ui/cls";
import type { TableColumn } from "../../ui/table/types";
import { RunPill } from "./RunPill";
import styles from "./Runs.module.css";
import { durationMinutes, runName, usdShort } from "./runs-view";

/** The name; the run card is RN04, so it is drawn as the reference draws it, without an action (Q55). */
function NameCell(props: { name: string; onOpen: () => void }) {
  return (
    <button type="button" className={cls(styles.rowlink)} onClick={props.onOpen}>
      <span className={cls(styles.ellipsis)}>{props.name}</span>
    </button>
  );
}

function Muted(props: { text: string }) {
  return <span className={cls(styles.muted, styles.nowrap)}>{props.text}</span>;
}

/** The history columns (prototype runs.js `histRow`, widths of runs.css `.tbl--fixed .col-*`). */
export function useHistoryColumns(): TableColumn<RunRow>[] {
  const { t, lang } = useT();
  const navigate = useNavigate();
  return useMemo(() => {
    const none = t("lg.none");
    const of = (value: string, limit: string) => t("rn.r.of", { value, limit });
    return [
      {
        id: "run",
        header: t("rn.col.run"),
        cell: (row) => (
          <NameCell name={runName(row, none)} onOpen={() => navigate(`/runs/${row.id}`)} />
        ),
        sort: { kind: "text", value: (row) => runName(row, none) },
        width: "25%",
      },
      {
        id: "status",
        header: t("rn.col.status"),
        cell: (row) => <RunPill status={row.status} />,
        width: "17%",
      },
      {
        id: "acts",
        header: t("rn.col.actions"),
        cell: (row) => (
          <Muted text={of(String(row.actions.done), String(row.actions.total ?? none))} />
        ),
        sort: { kind: "number", value: (row) => row.actions.done },
        width: "11%",
      },
      {
        id: "spent",
        header: t("rn.col.spent"),
        cell: (row) => (
          <Muted
            text={of(usdShort(lang, row.spent), row.limit ? usdShort(lang, row.limit) : none)}
          />
        ),
        sort: { kind: "bigint", value: (row) => usdSortKey(row.spent) },
        width: "14%",
      },
      {
        id: "start",
        header: t("rn.col.started"),
        cell: (row) => (
          <Muted text={`${formatDate(lang, row.startedAt)} ${formatTime(lang, row.startedAt)}`} />
        ),
        sort: { kind: "number", value: (row) => Date.parse(row.startedAt) },
        width: "18%",
      },
      {
        id: "dur",
        header: t("rn.col.duration"),
        cell: (row) => {
          const minutes = durationMinutes(row);
          return <Muted text={minutes === null ? none : formatDuration(t, minutes)} />;
        },
        sort: { kind: "number", value: (row) => durationMinutes(row) },
        width: "10%",
      },
    ];
  }, [t, lang, navigate]);
}
