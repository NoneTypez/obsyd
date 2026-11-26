import { useId, useState } from "react";
import { useT } from "../../../../core/i18n/I18nProvider";
import type { PluginChoice, ProjectsService, TaskRow } from "../../../../core/projects-service";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { SelectMenu } from "../../../../ui/SelectMenu";
import { TextField } from "../../../../ui/TextField";
import styles from "../../dialogs/Dialogs.module.css";
import { useChange } from "../../dialogs/use-change";

// The value of «No plugin (marked by hand)» in the select; a plugin's value is its id.
const NONE = "";

/** «No plugin» and the plugins of the core; a task keeps a plugin no longer offered (disabled since). */
function pluginOptions(t: (key: string) => string, plugins: PluginChoice[], task?: TaskRow) {
  const kept = task?.plugin;
  const choices = kept && !plugins.some((p) => p.id === kept.id) ? [...plugins, kept] : plugins;
  return [
    { value: NONE, label: t("pj.task.plugin.none") },
    ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
  ];
}

function TaskFields(props: {
  label: string;
  labelError: boolean;
  plugin: string;
  options: { value: string; label: string }[];
  onLabel: (label: string) => void;
  onPlugin: (plugin: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <div className={cls(styles.form)}>
      <TextField
        id={`${id}-label`}
        label={t("pj.task.label")}
        value={props.label}
        error={props.labelError ? t("pj.task.label.error") : undefined}
        onChange={(event) => props.onLabel(event.target.value)}
      />
      <SelectMenu
        id={`${id}-plugin`}
        label={t("pj.task.plugin")}
        value={props.plugin}
        options={props.options}
        onChange={props.onPlugin}
      />
    </div>
  );
}

/**
 * «New task» and «Edit task» (PJ-04): the label (an empty one is refused under the field before the core is asked,
 * and when the core refuses it; the button stays off until it is typed) and the plugin. Any other refusal is one
 * line.
 */
export function TaskFormDialog(props: {
  service: ProjectsService | undefined;
  projectId: string;
  plugins: PluginChoice[];
  task?: TaskRow | undefined;
  start?: { labelError: boolean; still: boolean };
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { task, service } = props;
  const [label, setLabel] = useState(task?.label ?? "");
  const [plugin, setPlugin] = useState(task?.plugin?.id ?? NONE);
  const [labelError, setLabelError] = useState(props.start?.labelError === true);
  const change = useChange();
  const save = () => {
    if (!label.trim()) return setLabelError(true);
    if (!service) return;
    const pluginId = plugin === NONE ? null : plugin;
    const send = () =>
      task
        ? service.updateTask({ taskId: task.id, label, pluginId })
        : service.addTask({ projectId: props.projectId, label, pluginId });
    const empty = (error: unknown) => error === "LabelEmpty" && setLabelError(true) === undefined;
    void change.run(send, props.onDone, empty);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.start?.still !== true}
      size="md"
      icon="log"
      title={t(task ? "pj.task.edit.title" : "pj.task.new.title")}
      body={t("pj.task.lead")}
      footer={[
        <Button key="cancel" kind="ghost" onClick={props.onClose}>
          {t("common.button.cancel")}
        </Button>,
        <Button
          key="save"
          kind="primary"
          disabled={labelError}
          loading={change.status === "busy"}
          onClick={save}
        >
          {t(task ? "common.button.save" : "pj.task.create")}
        </Button>,
      ]}
    >
      <TaskFields
        label={label}
        labelError={labelError}
        plugin={plugin}
        options={pluginOptions(t, props.plugins, task)}
        onLabel={(text) => {
          setLabel(text);
          setLabelError(false);
        }}
        onPlugin={setPlugin}
      />
      {change.status === "failed" ? (
        <p className={cls(styles.failed)}>{t("pj.error.text")}</p>
      ) : null}
    </Dialog>
  );
}
