import { useNavigate } from "react-router";
import type { TodoRow } from "../../../core/dashboard-service";
import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import styles from "../tiles.module.css";

/** The unfinished tasks of the projects; «Open» leads to the project's progress, where a task is marked done. */
export function TodoList(props: { todo: TodoRow[] }) {
  const { t, plural, lang } = useT();
  const navigate = useNavigate();
  return props.todo.map((row) => (
    <div key={row.taskId} className={cls(styles.todo)}>
      <div className={cls(styles.todoMain)}>
        <p className={cls(styles.ellipsis)}>{row.task}</p>
        <p className={cls(styles.todoMeta)}>
          <span className={cls(styles.ellipsis)}>{row.project}</span>
          <span>{plural("dash.todo.left", row.total, { left: formatNumber(lang, row.left) })}</span>
        </p>
      </div>
      <Button
        kind="ghost"
        aria-label={`${t("dash.todo.open")}: ${row.task}`}
        onClick={() => navigate(`/projects/${row.projectId}/progress`)}
      >
        {t("dash.todo.open")}
      </Button>
    </div>
  ));
}
