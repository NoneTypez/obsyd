import { useEffect, useId, useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { ProgressMatrix, ProjectsService } from "../../../../core/projects-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { Radio, RadioGroup } from "../../../../ui/Radio";
import { useReadyHold } from "../../../../ui/ReadySignal";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { useAlive } from "../../../../ui/useAlive";
import styles from "../../dialogs/Dialogs.module.css";
import { useChange } from "../../dialogs/use-change";
import { firstOpenTask, type MarkKind, markChoices, markTarget } from "./mark-state";

/** The progress of the project, read when the dialog opens (the choices are who has not done the task). */
function useMatrix(service: ProjectsService | undefined, projectId: string) {
  const [matrix, setMatrix] = useState<ProgressMatrix | undefined>();
  const [failed, setFailed] = useState(false);
  const alive = useAlive();
  useEffect(() => {
    service?.progress(projectId).then(
      (data) => alive.current && setMatrix(data),
      () => alive.current && setFailed(true),
    );
  }, [service, projectId]);
  useReadyHold(service !== undefined && matrix === undefined && !failed);
  return { matrix, failed };
}

function MarkFields(props: {
  matrix: ProgressMatrix | undefined;
  task: string;
  kind: MarkKind;
  target: string;
  onTask: (task: string) => void;
  onKind: (kind: MarkKind) => void;
  onTarget: (target: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const tasks = (props.matrix?.tasks ?? []).map((task) => ({ value: task.id, label: task.label }));
  const choices = props.matrix ? markChoices(props.matrix, props.task, props.kind) : [];
  return (
    <div className={cls(styles.form)}>
      <SelectMenu
        id={`${id}-task`}
        label={t("pj.mark.task")}
        value={props.task}
        options={tasks}
        onChange={props.onTask}
      />
      <RadioGroup
        name={`${id}-for`}
        label={t("pj.mark.for")}
        row
        value={props.kind}
        onChange={(v) => props.onKind(v === "wallet" ? "wallet" : "profile")}
      >
        <Radio value="profile" label={t("pj.mark.profile")} />
        <Radio value="wallet" label={t("pj.mark.wallet")} />
      </RadioGroup>
      <SelectMenu
        id={`${id}-target`}
        label={t(props.kind === "wallet" ? "pj.mark.target.wallet" : "pj.mark.target.profile")}
        value={props.target}
        options={choices}
        disabled={choices.length === 0}
        onChange={props.onTarget}
      />
    </div>
  );
}

/**
 * «Mark a task done» (PJ-05, J03): the task, for a profile or one of its wallets, and which one — only those that
 * have not done the task. The core records the mark without running a plugin; a refusal is one line.
 */
export function MarkDoneDialog(props: {
  service: ProjectsService | undefined;
  projectId: string;
  start: { task?: string | undefined; kind: MarkKind; still: boolean };
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { matrix, failed } = useMatrix(props.service, props.projectId);
  const [task, setTask] = useState(props.start.task);
  const [kind, setKind] = useState<MarkKind>(props.start.kind);
  const [chosen, setChosen] = useState<string | undefined>();
  const change = useChange();
  const shownTask = task ?? (matrix ? firstOpenTask(matrix) : undefined) ?? "";
  const choices = matrix ? markChoices(matrix, shownTask, kind) : [];
  const target = choices.some((c) => c.value === chosen) ? chosen : choices[0]?.value;
  const mark = () => {
    const service = props.service;
    if (!service || !target) return;
    const request = { taskId: shownTask, target: markTarget(kind, target) };
    void change.run(() => service.markDone(request), props.onDone);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={!props.start.still}
      size="md"
      icon="check"
      title={t("pj.mark.title")}
      body={t("pj.mark.lead")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="mark"
          kind="primary"
          disabled={!target}
          loading={change.status === "busy"}
          onClick={mark}
        >
          {t("pj.mark.action")}
        </Button>,
      ]}
    >
      <MarkFields
        matrix={matrix}
        task={shownTask}
        kind={kind}
        target={target ?? ""}
        onTask={setTask}
        onKind={setKind}
        onTarget={setChosen}
      />
      {failed || change.status === "failed" ? (
        <p className={cls(styles.failed)}>{t("pj.error.text")}</p>
      ) : null}
    </Dialog>
  );
}
