import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { InstallKind } from "../../../core/stub/stub-plugins";
import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import type { DialogProps } from "../../../ui/Dialog";
import { Steps } from "../../../ui/Steps";
import { TextField } from "../../../ui/TextField";
import styles from "./Install.module.css";
import { Checks, FolderRow, Hashes, Passed, Problems } from "./InstallParts";
import { expectedOf, type InstallStep, stepsOf } from "./install-state";
import { refusalTitle } from "./problem-text";
import type { useInstall } from "./use-install";

export type View = Pick<DialogProps, "icon" | "tone" | "title" | "body" | "children" | "footer">;
export type Flow = ReturnType<typeof useInstall>;
type T = ReturnType<typeof useT>["t"];
type Of<K extends InstallStep["kind"]> = Extract<InstallStep, { kind: K }>;
export interface Ctx {
  t: T;
  flow: Flow;
  kind: InstallKind;
  /** A still of the reference: the check shows two parts done. */
  still: boolean;
  cancel: ReactNode;
  close: () => void;
}

function StepMarks(props: { step: InstallStep }) {
  const { t } = useT();
  const keys = ["pick", "check", "confirm"] as const;
  const steps = stepsOf(props.step).map((mark, i) => ({
    ...mark,
    label: t(`pl.inst.step.${keys[i]}`),
  }));
  return <Steps label={t("pl.inst.title.plugin")} steps={steps} />;
}

const failedLine = (t: T, failed: boolean | undefined) =>
  failed ? (
    <p key="failed" className={styles.failed}>
      {t("pj.error.text")}
    </p>
  ) : null;

export function headOf(t: T, kind: InstallKind): Pick<View, "icon" | "title" | "body"> {
  const adapter = kind === "adapter";
  return {
    icon: adapter ? "exchanges" : "plugins",
    title: t(adapter ? "pl.inst.title.adapter" : "pl.inst.title.plugin"),
    body: t("pl.inst.lead"),
  };
}

/** Choose a folder, then (picked) the hash the author gave, if any; the check needs a valid one or none. */
export function chooseView(ctx: Ctx, step: Of<"pick"> | Of<"picked">): View {
  const { t, flow } = ctx;
  const picked = step.kind === "picked" ? step : undefined;
  const choose = picked ? (
    <>
      <FolderRow folder={picked.folder} />
      <TextField
        id="pl-expected"
        label={t("pl.inst.expected")}
        hint={t("pl.inst.expected.hint")}
        mono
        invalid={!expectedOf(picked.expected).ok}
        value={picked.expected}
        onChange={(event) => flow.setExpected(event.target.value)}
      />
    </>
  ) : (
    <>
      <Button block size="lg" icon="folder" onClick={() => void flow.pick()}>
        {t(ctx.kind === "adapter" ? "pl.inst.choose.adapter" : "pl.inst.choose.plugin")}
      </Button>
      <p className={styles.hint}>{t("pl.inst.hint")}</p>
    </>
  );
  const ready = picked !== undefined && expectedOf(picked.expected).ok;
  const run = (
    <Button
      key="run"
      kind="primary"
      disabled={!ready}
      onClick={() => picked && void flow.check(picked.folder, picked.expected)}
    >
      {t("pl.inst.run")}
    </Button>
  );
  const children = [
    <StepMarks key="marks" step={step} />,
    <div key="choose" className={styles.stack}>
      {choose}
    </div>,
    failedLine(t, step.failed),
  ];
  return { ...headOf(t, ctx.kind), children, footer: [ctx.cancel, run] };
}

export function checkingView(ctx: Ctx, step: Of<"checking">): View {
  const children = [
    <StepMarks key="marks" step={step} />,
    <FolderRow key="folder" folder={step.folder} />,
    <Checks key="checks" done={ctx.still ? 2 : 0} />,
  ];
  return {
    ...headOf(ctx.t, ctx.kind),
    body: ctx.t("pl.inst.checking"),
    children,
    footer: ctx.cancel,
  };
}

/** The package passed: what it is and asks for, the whole hash, and the trust that opens «Install». */
export function confirmView(ctx: Ctx, step: Of<"confirm">): View {
  const { t, flow } = ctx;
  const go = (
    <Button
      key="go"
      kind="primary"
      disabled={!step.trusted || step.busy}
      onClick={() => void flow.install()}
    >
      {t(ctx.kind === "adapter" ? "pl.inst.action.adapter" : "pl.inst.action.plugin")}
    </Button>
  );
  const trust = (
    <Checkbox
      key="trust"
      id="pl-trust"
      label={t("pl.inst.trust")}
      checked={step.trusted}
      onChange={flow.setTrusted}
    />
  );
  const children = [
    <StepMarks key="marks" step={step} />,
    <Passed key="passed" package={step.package} />,
    trust,
    failedLine(t, step.failed),
  ];
  return { ...headOf(t, ctx.kind), icon: "check", children, footer: [ctx.cancel, go] };
}

/** A refusal: the problems (or a folder changed after the check) or the two hashes; then another folder. */
export function refusedView(ctx: Ctx, step: Of<"error"> | Of<"mismatch">): View {
  const { t, flow } = ctx;
  const footer = [
    <Button key="close" kind="ghost" onClick={ctx.close}>
      {t("common.button.close")}
    </Button>,
    <Button key="again" kind="primary" icon="folder" onClick={flow.again}>
      {t("pl.inst.err.again")}
    </Button>,
  ];
  const lead = [
    <StepMarks key="marks" step={step} />,
    <FolderRow key="folder" folder={step.folder} />,
  ];
  if (step.kind === "mismatch") {
    const children = [
      ...lead,
      <Hashes key="hashes" entered={step.entered} computed={step.computed} />,
    ];
    return {
      icon: "alert",
      tone: "danger",
      title: t("pl.inst.err.hash.title"),
      body: t("pl.inst.err.hash.text"),
      children,
      footer,
    };
  }
  const problems = (
    <Problems
      key="problems"
      problems={step.problems}
      folder={step.folder.name}
      changed={step.changed}
    />
  );
  const title = step.changed ? t("pl.inst.err.check.title") : refusalTitle(t, step.problems);
  return {
    icon: "alert",
    tone: "danger",
    title,
    body: t("pl.inst.err.manifest.text"),
    children: [...lead, problems],
    footer,
  };
}
