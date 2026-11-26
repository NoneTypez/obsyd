import { useMemo } from "react";
import { formatNumber } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProgressMatrix, ProgressRow } from "../../../../core/projects-service";
import { cls } from "../../../../ui/cls";
import { EmptyState } from "../../../../ui/EmptyState";
import { ErrorState } from "../../../../ui/ErrorState";
import { Icon } from "../../../../ui/Icon";
import { Table } from "../../../../ui/table/Table";
import type { TableColumn } from "../../../../ui/table/types";
import { SkeletonRows } from "../../SkeletonRows";
import styles from "../Project.module.css";
import type { TabLoad } from "../use-tab-read";
import own from "./Progress.module.css";
import { isEmptyMatrix, type ProgressFilter, shownRows } from "./progress-view";

/** A done or open mark of one task (prototype `.mark--done` / `.mark--todo`). */
function Mark(props: { done: boolean }) {
  const { t } = useT();
  const label = t(props.done ? "pj.prog.cell.done" : "pj.prog.cell.todo");
  return (
    <span role="img" aria-label={label} className={cls(own.mark, props.done ? own.done : own.todo)}>
      <Icon name={props.done ? "check" : "circle"} size="sm" />
    </span>
  );
}

/** Profile, one column per task (its label cut, as the schema keeps no short name: Q92), «N of M». */
function useColumns(matrix: ProgressMatrix): TableColumn<ProgressRow>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const total = matrix.tasks.length;
    const count = (row: ProgressRow) =>
      t("pj.prog.count", {
        done: formatNumber(lang, row.done.length),
        total: formatNumber(lang, total),
      });
    return [
      {
        id: "profile",
        header: t("pj.prog.col.profile"),
        cell: (row) => <span className={cls(styles.ellipsis)}>{row.name}</span>,
        width: "18%",
      },
      ...matrix.tasks.map((task) => ({
        id: `task-${task.id}`,
        header: task.label,
        cell: (row: ProgressRow) => <Mark done={row.done.includes(task.id)} />,
      })),
      {
        id: "done",
        header: t("pj.prog.col.done"),
        cell: (row) => (
          <span className={cls(row.done.length === total && styles.muted)}>{count(row)}</span>
        ),
        align: "end" as const,
        width: "10%",
      },
    ];
  }, [matrix, t, lang]);
}

function Matrix(props: { matrix: ProgressMatrix; filter: ProgressFilter }) {
  const { t, lang } = useT();
  const columns = useColumns(props.matrix);
  return (
    <div className={cls(styles.table, own.matrix)}>
      <Table
        aria-label={t("pj.tab.progress")}
        layout="fixed"
        columns={columns}
        rows={shownRows(props.matrix, props.filter)}
        getRowId={(row) => row.profileId}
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

/** The progress tab (PJ-02, J03): placeholders, the failure with «Retry», nothing to track, or the matrix. */
export function ProgressTab(props: {
  load: TabLoad<ProgressMatrix>;
  filter: ProgressFilter;
  onRetry: () => void;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") {
    return (
      <div className={cls(styles.body)}>
        <SkeletonRows rows={10} />
      </div>
    );
  }
  if (load.kind === "error") {
    return (
      <div className={cls(styles.body)}>
        <ErrorState
          center
          title={t("pj.error.tab")}
          text={t("pj.prog.error")}
          onRetry={props.onRetry}
        />
      </div>
    );
  }
  if (isEmptyMatrix(load.data)) {
    return (
      <div className={cls(styles.body)}>
        <EmptyState
          center
          icon="projects"
          title={t("pj.prog.empty.title")}
          text={t("pj.prog.empty.text")}
        />
      </div>
    );
  }
  return <Matrix matrix={load.data} filter={props.filter} />;
}
