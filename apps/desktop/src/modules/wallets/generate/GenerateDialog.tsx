import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import type { WalletsService } from "../../../core/wallets-service";
import { Button } from "../../../ui/Button";
import { Dialog, type DialogProps } from "../../../ui/Dialog";
import { Meter } from "../../../ui/Meter";
import { useReadyHold } from "../../../ui/ReadySignal";
import { GenerateConfig, GeneratePreview } from "./GenerateSteps";
import { canPreview, type GenerateStart, type GenerateStep, totalOf } from "./generate-state";
import { useGenerate } from "./use-generate";

type StepView = Pick<DialogProps, "icon" | "title" | "body" | "children" | "footer">;
type Flow = ReturnType<typeof useGenerate> & { networks: string[] };
interface Ctx {
  t: ReturnType<typeof useT>["t"];
  plural: ReturnType<typeof useT>["plural"];
  lang: ReturnType<typeof useT>["lang"];
  flow: Flow;
  close: () => void;
  onClose: () => void;
}

function Ghost(props: { label: string; onClick: () => void }) {
  return (
    <Button kind="ghost" onClick={props.onClick}>
      {props.label}
    </Button>
  );
}

function Primary(props: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button kind="primary" onClick={props.onClick} disabled={props.disabled === true}>
      {props.label}
    </Button>
  );
}

const config = ({ t, flow, close }: Ctx): StepView => ({
  icon: "wallets",
  title: t("wl.gen.title"),
  body: t("wl.gen.lead"),
  children: <GenerateConfig networks={flow.networks} form={flow.form} onForm={flow.setForm} />,
  footer: (
    <>
      <Ghost label={t("common.button.cancel")} onClick={close} />
      <Primary
        label={t("wl.gen.next")}
        onClick={() => flow.setStep({ kind: "preview" })}
        disabled={!canPreview(flow.form)}
      />
    </>
  ),
});

const preview = ({ t, plural, flow }: Ctx): StepView => ({
  icon: "wallets",
  title: t("wl.gen.preview.title"),
  body: plural("wl.gen.total", totalOf(flow.form)),
  children: <GeneratePreview form={flow.form} />,
  footer: (
    <>
      <Ghost label={t("wl.gen.back")} onClick={() => flow.setStep({ kind: "config" })} />
      <Primary label={t("wl.gen.run")} onClick={() => void flow.run(flow.form)} />
    </>
  ),
});

function progress({ t, lang, close }: Ctx, step: Extract<GenerateStep, { kind: "progress" }>) {
  const vars = { done: formatNumber(lang, step.done), total: formatNumber(lang, step.total) };
  // Whole percents, as the reference bar (63 % at 38 of 60).
  const value = step.total > 0 ? Math.round((step.done / step.total) * 100) : 0;
  return {
    icon: "wallets",
    title: t("wl.gen.title"),
    body: t("wl.gen.progress", vars),
    children: <Meter value={value} label={t("common.progress")} stop={false} />,
    footer: <Ghost label={t("common.button.cancel")} onClick={close} />,
  } satisfies StepView;
}

const done = ({ t, plural, onClose }: Ctx, count: number): StepView => ({
  icon: "check",
  title: t("wl.gen.done.title"),
  body: plural("wl.gen.done.body", count),
  footer: <Primary label={t("common.button.close")} onClick={onClose} />,
});

function viewOf(ctx: Ctx, step: GenerateStep): StepView {
  if (step.kind === "config") return config(ctx);
  if (step.kind === "preview") return preview(ctx);
  if (step.kind === "progress") return progress(ctx, step);
  return done(ctx, step.count);
}

/**
 * Generate wallets (WL-04, W03): the networks, the count and the place, a preview, the batch with the progress
 * of the core and «Cancel», the result. The list is read again after a batch.
 */
export function GenerateDialog(props: {
  service: WalletsService | undefined;
  /** The step a reference state opens at; it also keeps the focus off the controls for the still shot. */
  start?: GenerateStart | undefined;
  onClose: () => void;
  onGenerated: () => void;
}) {
  const { t, plural, lang } = useT();
  const flow = useGenerate(props.service, props.start, props.onGenerated);
  const { step, networks } = flow;
  const reached = props.start === undefined || props.start === "config" || step.kind !== "config";
  useReadyHold(networks === null || !reached);
  if (networks === null) return null;
  // Closing while the batch runs is «Cancel»: the core stores nothing of it.
  const close = () => {
    if (step.kind === "progress") flow.cancel();
    props.onClose();
  };
  const ctx: Ctx = { t, plural, lang, flow: { ...flow, networks }, close, onClose: props.onClose };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : close())}
      size="md"
      autoFocus={props.start === undefined}
      {...viewOf(ctx, step)}
    />
  );
}
