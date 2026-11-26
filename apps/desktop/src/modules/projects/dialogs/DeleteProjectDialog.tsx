import { useT } from "../../../core/i18n/I18nProvider";
import type { ProjectRow, ProjectsService } from "../../../core/projects-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import styles from "./Dialogs.module.css";
import { useChange } from "./use-change";

/**
 * «Delete project» (J01): its checklist, marks and notes go; profiles, wallets and transactions stay. A refusal (a
 * project with runs, `HasRuns`) keeps the dialog with one line: the catalog has no words of its own for it (Q91).
 */
export function DeleteProjectDialog(props: {
  service: ProjectsService | undefined;
  row: ProjectRow;
  still?: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const change = useChange();
  const remove = () => {
    const { service } = props;
    if (service) void change.run(() => service.remove(props.row.id), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      tone="danger"
      icon="trash"
      title={t("pj.del.title", { name: props.row.name })}
      body={t("pj.del.body")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button key="delete" kind="danger" loading={change.status === "busy"} onClick={remove}>
          {t("pj.del.action")}
        </Button>,
      ]}
    >
      {change.status === "failed" ? (
        <p className={cls(styles.failed)}>{t("pj.error.text")}</p>
      ) : null}
    </Dialog>
  );
}
