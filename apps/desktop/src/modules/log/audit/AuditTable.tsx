import { formatDateTime, formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { AuditRow } from "../../../core/log-service";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import { Table } from "../../../ui/table/Table";
import type { TableColumn } from "../../../ui/table/types";
import styles from "../Log.module.css";
import { actionText, objectText, resultPill, whyText } from "./audit-view";

function Cut(props: { text: string }) {
  return (
    <span className={cls(styles.ellipsis)} title={props.text}>
      {props.text}
    </span>
  );
}

function useColumns(): TableColumn<AuditRow>[] {
  const { t, lang } = useT();
  return [
    {
      id: "time",
      header: t("lg.col.time"),
      width: "14%",
      cell: (row) => <span className={cls(styles.time)}>{formatDateTime(lang, row.at)}</span>,
    },
    {
      id: "action",
      header: t("lg.col.action"),
      width: "22%",
      cell: (row) => <Cut text={actionText(row.action, t)} />,
    },
    {
      id: "object",
      header: t("lg.col.object"),
      width: "34%",
      cell: (row) => <Cut text={objectText(row.object, t, lang)} />,
    },
    {
      id: "result",
      header: t("lg.col.result"),
      width: "30%",
      cell: (row) => {
        const why = whyText(row.why, t);
        return (
          <span className={cls(styles.result)}>
            <Pill {...resultPill(row.result)}>{t(`lg.aud.res.${row.result}`)}</Pill>
            {why ? (
              <span className={cls(styles.ellipsis, styles.muted)} title={why}>
                {why}
              </span>
            ) : null}
          </span>
        );
      },
    },
  ];
}

/** The audit records, newest first; what follows them (the count, «Load more») under the rows. */
export function AuditTable(props: { rows: AuditRow[]; after?: React.ReactNode }) {
  const { t, lang } = useT();
  return (
    <Table
      aria-label={t("lg.tab.audit")}
      layout="fixed"
      columns={useColumns()}
      rows={props.rows}
      getRowId={(row) => String(row.seq)}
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
