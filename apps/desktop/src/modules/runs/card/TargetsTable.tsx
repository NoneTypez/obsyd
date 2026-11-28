import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ItemState, RunTargetRow } from "../../../core/runs-service";
import { cls } from "../../../ui/cls";
import type { IconName } from "../../../ui/Icon";
import { Pill, type PillKind } from "../../../ui/Pill";
import { Table } from "../../../ui/table/Table";
import type { TableColumn } from "../../../ui/table/types";
import styles from "./RunCard.module.css";
import { errorKey, orderTargets } from "./run-view";

// prototype runs.js `ITEM`: the word and the icon always come with the colour.
const ITEM: Record<ItemState, { kind?: PillKind; icon: IconName }> = {
  queued: { icon: "clock" },
  running: { kind: "run", icon: "refresh" },
  done: { kind: "done", icon: "check" },
  failed: { kind: "failed", icon: "alert" },
  stopped: { kind: "stopped", icon: "stop" },
};

function useColumns(steps: number): TableColumn<RunTargetRow>[] {
  const { t, lang } = useT();
  const error = (row: RunTargetRow) => {
    const key = errorKey(row.error);
    return key ? t(key) : "";
  };
  return [
    {
      id: "target",
      header: t("rn.r.col.target"),
      width: "32%",
      cell: (row) => <span className={cls(styles.ellipsis)}>{row.name}</span>,
      title: (row) => row.name,
    },
    {
      id: "status",
      header: t("rn.r.col.status"),
      width: "17%",
      cell: (row) => (
        <Pill kind={ITEM[row.status].kind} icon={ITEM[row.status].icon}>
          {t(`rn.item.${row.status}`)}
        </Pill>
      ),
    },
    {
      id: "steps",
      header: t("rn.r.col.steps"),
      width: "10%",
      cell: (row) => (
        <span className={cls(styles.muted)}>
          {t("rn.r.step", {
            done: formatNumber(lang, row.stepsDone),
            total: formatNumber(lang, steps),
          })}
        </span>
      ),
    },
    {
      id: "tries",
      header: t("rn.r.col.tries"),
      width: "9%",
      cell: (row) => <span className={cls(styles.muted)}>{formatNumber(lang, row.attempts)}</span>,
    },
    {
      id: "error",
      header: t("rn.r.col.error"),
      cell: (row) => <span className={cls(styles.ellipsis)}>{error(row)}</span>,
      title: error,
    },
  ];
}

/** The targets of the run: in flight first, then the failed ones, then the rest (prototype `itemsTable`). */
export function TargetsTable(props: { targets: RunTargetRow[]; steps: number }) {
  const { t, lang } = useT();
  return (
    <div className={cls(styles.items)}>
      <Table
        aria-label={t("rn.r.targets")}
        layout="fixed"
        flush
        columns={useColumns(props.steps)}
        rows={orderTargets(props.targets)}
        getRowId={(row) => row.id}
        labels={{
          selectAll: "",
          row: () => "",
          menu: t("common.button.more"),
          selection: t("common.selection"),
          selected: (count) => formatNumber(lang, count),
        }}
      />
    </div>
  );
}
