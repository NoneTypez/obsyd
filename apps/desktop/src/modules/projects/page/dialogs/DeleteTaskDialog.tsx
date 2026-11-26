import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProjectsService, TaskRow } from "../../../../core/projects-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import styles from "../../dialogs/Dialogs.module.css";
import { useChange } from "../../dialogs/use-change";

/** «Delete task» (PJ-04): its marks go; plugins and run history stay. A refusal keeps the dialog with one line. */
export function DeleteTaskDialog(props: {
  service: ProjectsService | undefined;
  task: TaskRow;
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const change = useChange();
  const remove = () => {
    const { service } = props;
    if (service) void change.run(() => service.removeTask(props.task.id), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      tone="danger"
      icon="trash"
      title={t("pj.taskdel.title", { name: props.task.label })}
      body={t("pj.taskdel.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="delete" kind="danger" loading={change.status === "busy"} onClick={remove}>
          {t("pj.taskdel.action")}
        </Button>,
      ]}
    >
      {change.status === "failed" ? (
        <p className={cls(styles.failed)}>{t("pj.error.text")}</p>
      ) : null}
    </Dialog>
  );
}
