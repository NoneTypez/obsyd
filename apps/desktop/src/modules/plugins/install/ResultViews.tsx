import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import { FolderRow, Hashes, Passed, Problems } from "./InstallParts";
import { type Ctx, failedLine, headOf, type Of, StepMarks, type View } from "./InstallViews";
import { refusalTitle } from "./problem-text";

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
