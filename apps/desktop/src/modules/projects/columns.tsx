import { useMemo } from "react";
import { formatNumber, formatTime } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProjectRow } from "../../core/projects-service";
import { ChainStack } from "../../ui/brand/ChainStack";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import { Pill } from "../../ui/Pill";
import type { TableColumn } from "../../ui/table/types";
import styles from "./Projects.module.css";
import { progressKey, statusPill } from "./projects-view";

/** The name; it leads to the project card with J02 and has no action until then (Q55). */
function NameCell(props: { name: string }) {
  return (
    <button type="button" className={cls(styles.rowlink)}>
      <span className={cls(styles.ellipsis)}>{props.name}</span>
    </button>
  );
}

function Status(props: { row: ProjectRow }) {
  const { t } = useT();
  const pill = statusPill(props.row.status);
  return (
    <Pill icon={null} {...(pill.kind ? { kind: pill.kind } : {})}>
      {t(pill.key)}
    </Pill>
  );
}

/** «45 of 52» profiles finished, over a meter of the whole percent (as the reference rounds it). */
function Progress(props: { row: ProjectRow }) {
  const { t, lang } = useT();
  const { done, total } = props.row.profiles;
  const text = t("pj.progress", {
    done: formatNumber(lang, done),
    total: formatNumber(lang, total),
  });
  return (
    <span className={cls(styles.tasks)}>
      <span className={cls(styles.muted)}>{text}</span>
      <Meter value={total ? Math.round((done / total) * 100) : 0} label={text} stop={false} />
    </span>
  );
}

/** The columns of the projects table (PJ-01): name, networks, status, profiles finished, tasks, updated. `slots`
 * keeps room for the widest network stack of the list (the table draws a window of rows). */
export function useProjectColumns(slots: number): TableColumn<ProjectRow>[] {
  const { t, plural, lang } = useT();
  return useMemo(
    () => [
      {
        id: "name",
        header: t("pj.col.project"),
        cell: (row) => <NameCell name={row.name} />,
        sort: { kind: "text", value: (row) => row.name },
        grow: true,
      },
      {
        id: "networks",
        header: t("pj.col.networks"),
        cell: (row) => <ChainStack chains={row.chains} slots={slots} />,
      },
      { id: "status", header: t("pj.col.status"), cell: (row) => <Status row={row} /> },
      {
        id: "progress",
        header: t("pj.col.progress"),
        cell: (row) => <Progress row={row} />,
        sort: { kind: "number", value: progressKey },
      },
      {
        id: "tasks",
        header: t("pj.col.tasks"),
        cell: (row) => (
          <span className={cls(styles.muted)}>{plural("pj.tasksCount", row.tasks)}</span>
        ),
        sort: { kind: "number", value: (row) => row.tasks },
      },
      {
        id: "updated",
        header: t("pj.col.updated"),
        cell: (row) => <span className={cls(styles.muted)}>{formatTime(lang, row.updatedAt)}</span>,
        sort: { kind: "number", value: (row) => Date.parse(row.updatedAt) },
      },
    ],
    [t, plural, lang, slots],
  );
}
