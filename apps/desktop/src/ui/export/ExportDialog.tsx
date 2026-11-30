import { useState } from "react";
import type { ExportService } from "../../core/export-service";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Banner } from "../Banner";
import { Button } from "../Button";
import { Dialog, DialogClose, type OpenProps } from "../Dialog";
import { ExportFormView } from "./ExportFormView";
import { ExportResult } from "./ExportResult";
import type { ExportScope, ExportStart } from "./export-state";
import { type ExportFlowOptions, useExportFlow } from "./use-export-flow";

export interface ExportDialogProps extends OpenProps {
  /** The sets ticked when the dialog opens: the set of the table that opened it, or none (Settings, Data). */
  start: ExportStart;
  /** The rows selected in that table (its `SelectionStore`): they narrow its own set only. */
  scope?: ExportScope;
  /** For the stub reference states: export as soon as the data is in. */
  submitOnOpen?: boolean;
  autoFocus?: boolean;
  /** Where the focus goes on close when no `trigger` opened the dialog (`Dialog.returnFocus`). */
  returnFocus?: () => HTMLElement | null | undefined;
}

/**
 * The one export dialog (C08, ADR 0022): any data set of the core, any rows and columns, secret columns behind
 * the master password and the word, a preview without secrets, then the result. Without the export service of the
 * core it renders nothing.
 */
export function ExportDialog(props: ExportDialogProps) {
  const service = useService("export");
  return service ? <Connected {...props} service={service} /> : null;
}

function useOpenState(props: OpenProps): [boolean, (open: boolean) => void] {
  const [own, setOwn] = useState(props.defaultOpen ?? false);
  const open = props.open ?? own;
  return [
    open,
    (next) => {
      setOwn(next);
      props.onOpenChange?.(next);
    },
  ];
}

function Connected(props: ExportDialogProps & { service: ExportService }) {
  const { t } = useT();
  const [open, setOpen] = useOpenState(props);
  const options: ExportFlowOptions = {
    start: props.start,
    scope: props.scope,
    submitOnOpen: props.submitOnOpen,
  };
  const flow = useExportFlow(props.service, options, t("wl.exp.keys.word"), open);
  const done = flow.outcome !== undefined;
  const onOpenChange = (next: boolean) => {
    if (next) flow.reset();
    setOpen(next);
  };
  const form =
    typeof flow.data === "object" && flow.form && flow.summary ? (
      <ExportFormView
        flow={{ ...flow, form: flow.form, summary: flow.summary }}
        data={flow.data}
        scope={props.scope}
        date={props.service.fileDate()}
      />
    ) : flow.data === "failed" ? (
      <Banner>{t("ex2.error")}</Banner>
    ) : null;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={props.trigger}
      {...(props.returnFocus ? { returnFocus: props.returnFocus } : {})}
      autoFocus={props.autoFocus ?? true}
      size={done ? "sm" : "xl"}
      tall={!done}
      icon={done ? "check" : "download"}
      title={t(done ? "ex2.done.title" : "ex2.title")}
      body={done ? "" : t("ex2.note")}
      footer={
        done ? (
          <DialogClose>
            <Button kind="primary">{t("wl.exp.done.close")}</Button>
          </DialogClose>
        ) : (
          <>
            <DialogClose>
              <Button kind="ghost">{t("common.button.cancel")}</Button>
            </DialogClose>
            <Button
              kind="primary"
              disabled={!flow.summary?.canExport || flow.busy}
              onClick={() => void flow.submit()}
            >
              {t("wl.exp.action")}
            </Button>
          </>
        )
      }
    >
      {done && flow.outcome ? <ExportResult outcome={flow.outcome} /> : form}
    </Dialog>
  );
}
