import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletsService } from "../../../core/wallets-service";
import { Button } from "../../../ui/Button";
import { Dialog, type DialogProps } from "../../../ui/Dialog";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Failed, FileRow, Reading, Report } from "./ImportSteps";
import { type ImportStart, type ImportStep, isAllRejected } from "./import-state";
import { useImport } from "./use-import";

type StepView = Pick<DialogProps, "icon" | "tone" | "title" | "body" | "children" | "footer">;
type Flow = ReturnType<typeof useImport>;
type T = ReturnType<typeof useT>["t"];

function choose(t: T, flow: Flow, step: Extract<ImportStep, { kind: "pick" | "selected" }>) {
  const picked = step.kind === "selected" ? step : undefined;
  return (
    <>
      {picked ? (
        <FileRow file={picked.file} />
      ) : (
        <Button block size="lg" icon="folder" onClick={() => void flow.pick()}>
          {t("wl.imp.choose")}
        </Button>
      )}
      {step.failed ? <Failed /> : null}
    </>
  );
}

function head(t: T): Pick<StepView, "icon" | "title" | "body"> {
  return { icon: "download", title: t("wl.imp.title"), body: t("wl.imp.lead") };
}

function viewOf(t: T, flow: Flow, close: () => void): StepView {
  const { step } = flow;
  const ghost = (label: string, onClick: () => void) => (
    <Button kind="ghost" onClick={onClick}>
      {label}
    </Button>
  );
  if (step.kind === "pick" || step.kind === "selected") {
    const file = step.kind === "selected" ? step.file : undefined;
    const run = (
      <Button kind="primary" disabled={!file} onClick={() => file && void flow.run(file)}>
        {t("wl.imp.run")}
      </Button>
    );
    return {
      ...head(t),
      children: choose(t, flow, step),
      footer: [ghost(t("common.button.cancel"), close), run],
    };
  }
  if (step.kind === "loading") {
    const children = [
      <FileRow key="file" file={step.file} />,
      <Reading key="reading" done={step.done} total={step.total} />,
    ];
    return { ...head(t), children, footer: ghost(t("common.button.cancel"), close) };
  }
  const none = isAllRejected(step.summary);
  const report = { title: t("wl.imp.report.title"), body: none ? t("wl.imp.allrej") : "" };
  const children = [
    <Report key="report" summary={step.summary} />,
    step.failed ? <Failed key="failed" /> : null,
  ];
  if (none) {
    const footer = (
      <Button kind="primary" onClick={close}>
        {t("common.button.close")}
      </Button>
    );
    return { icon: "alert", tone: "danger", ...report, children, footer };
  }
  const footer = [
    ghost(t("wl.imp.delete.keep"), close),
    <Button key="delete" kind="danger" icon="trash" onClick={() => void flow.remove()}>
      {t("wl.imp.delete.action")}
    </Button>,
  ];
  return { icon: "check", ...report, children, footer };
}

/**
 * Import keys from a .txt file (WL-05, W04): the core's "Open" dialog, the import with the core's progress and
 * «Cancel», the report by line numbers, the offer to delete the file. The list is read again after an import.
 */
export function ImportDialog(props: {
  service: WalletsService | undefined;
  /** The step a reference state opens at; it also keeps the focus off the controls for the still shot. */
  start?: ImportStart | undefined;
  onClose: () => void;
  onImported: () => void;
}) {
  const { t } = useT();
  const flow = useImport(props.service, props.start, props.onImported, props.onClose);
  const reached =
    props.start === undefined || props.start === "pick" || reachedStart(props.start, flow.step);
  useReadyHold(!reached);
  // Closing while the core reads is «Cancel» (nothing is stored); otherwise the core forgets the file.
  const close = () => {
    if (flow.step.kind === "loading") flow.cancel();
    else flow.forget();
    props.onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : close())}
      size="md"
      autoFocus={props.start === undefined}
      {...viewOf(t, flow, close)}
    />
  );
}

function reachedStart(start: ImportStart, step: ImportStep): boolean {
  if (start === "selected") return step.kind === "selected";
  if (start === "loading") return step.kind === "loading" && step.done > 0;
  return step.kind === "report";
}
