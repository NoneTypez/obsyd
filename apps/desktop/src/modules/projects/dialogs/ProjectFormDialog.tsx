import { useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProjectInput, ProjectRow, ProjectsService } from "../../../core/projects-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Dialog } from "../../../ui/Dialog";
import styles from "./Dialogs.module.css";
import { ProjectFields } from "./ProjectFields";
import { useChange } from "./use-change";

// A new project starts on EVM and «New», as the reference draws it.
const BLANK: ProjectInput = { name: "", description: "", chains: ["evm"], status: "new" };

function fieldsOf(row: ProjectRow | undefined): ProjectInput {
  if (!row) return BLANK;
  return { name: row.name, description: row.description, chains: row.chains, status: row.status };
}

/**
 * «New project» and «Edit project» (PJ-03). An empty name is refused under the field before the core is asked (and
 * when the core refuses it); the button stays off until the name is typed. Any other refusal is one line.
 */
export function ProjectFormDialog(props: {
  service: ProjectsService | undefined;
  /** The project to edit; none for a new one. */
  row?: ProjectRow | undefined;
  /** A reference state: the field error shown, the focus off the controls. */
  start?: { nameError: boolean; still: boolean };
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { row, service } = props;
  const [fields, setFields] = useState<ProjectInput>(() => fieldsOf(row));
  const [nameError, setNameError] = useState(props.start?.nameError === true);
  const change = useChange();
  const set = (next: Partial<ProjectInput>) => {
    setFields((old) => ({ ...old, ...next }));
    if (next.name !== undefined) setNameError(false);
  };
  const save = () => {
    if (!fields.name.trim()) return setNameError(true);
    if (!service) return;
    const send = () => (row ? service.update(row.id, fields) : service.create(fields));
    const empty = (error: unknown) => error === "NameEmpty" && setNameError(true) === undefined;
    void change.run(send, props.onDone, empty);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.start?.still !== true}
      size="md"
      icon="projects"
      title={t(row ? "pj.form.edit.title" : "pj.form.new.title")}
      body={t("pj.form.lead")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="save"
          kind="primary"
          disabled={nameError}
          loading={change.status === "busy"}
          onClick={save}
        >
          {t(row ? "common.button.save" : "pj.form.create")}
        </Button>,
      ]}
    >
      <ProjectFields fields={fields} set={set} nameError={nameError} />
      {change.status === "failed" ? (
        <p className={cls(styles.failed)}>{t("pj.error.text")}</p>
      ) : null}
    </Dialog>
  );
}
