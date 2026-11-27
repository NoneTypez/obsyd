// The stand-in for a new run (RN03): the wizard of the reference (`run-new-demo.ts`) and its ten states from
// `screen=run-new&step=…&target=…&state=…&overlay=run-permit`. A start checks the typed number as the core does and
// puts a running run on the list.

import type {
  RunDraft,
  RunLimitsInput,
  RunPlan,
  RunRequest,
  RunRow,
  RunsService,
} from "../runs-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_RUN_OPTIONS, DEMO_RUN_PLAN } from "./run-new-demo";

export type RunNewStep = "project" | "targets" | "limits" | "preview" | "permit";
const STEPS: readonly RunNewStep[] = ["project", "targets", "limits", "preview", "permit"];

/** How the wizard opens in a reference state. */
export interface RunNewPreset {
  step: RunNewStep;
  /** The project already chosen (`target=`), none on the bare first step. */
  projectId: string | null;
  /** The limits of the state: all three empty, or a spend above the ceiling. */
  limits?: "empty" | "ceiling";
  /** The permission dialog stands open. */
  permit: boolean;
}

export function runNewPreset(dev: ScreenSelection): RunNewPreset | undefined {
  if (dev.screen !== "run-new") return undefined;
  const step = STEPS.find((known) => known === dev.extra.step) ?? "project";
  const preset: RunNewPreset = {
    step,
    projectId: dev.extra.target ?? null,
    permit: dev.overlay === "run-permit",
  };
  if (step === "limits" && dev.state === "empty") preset.limits = "empty";
  if (step === "limits" && dev.state === "error") preset.limits = "ceiling";
  return preset;
}

function planOf(request: RunRequest): RunPlan {
  return { ...DEMO_RUN_PLAN, targets: DEMO_RUN_PLAN.targets.slice(0, request.count) };
}

function runRow(request: RunRequest, limits: RunLimitsInput, targets: number): RunRow {
  const project = DEMO_RUN_OPTIONS.projects.find((p) => p.id === request.projectId);
  const plugin = DEMO_RUN_OPTIONS.plugins.find((p) => p.id === request.pluginId);
  const [whole = "0", fraction = ""] = (limits.maxUsd ?? "0").split(".");
  return {
    id: `new-${Date.now()}`,
    project: project?.name ?? "",
    plugin: plugin?.name ?? null,
    status: "running",
    actions: { done: 0, total: limits.maxActions ?? null },
    spent: { raw: "0", decimals: 0 },
    limit: { raw: `${whole}${fraction}`, decimals: fraction.length },
    startedAt: new Date().toISOString().slice(0, 19),
    finishedAt: null,
    deadline: new Date(Date.now() + (limits.hours ?? 0) * 3_600_000).toISOString().slice(0, 19),
    targets: { total: targets, failed: 0, stopped: 0 },
  };
}

/** «New run like this» of any demo run: its project, the reference's claim plugin and default limits. */
function draftOf(): RunDraft {
  return {
    projectId: "nebula",
    pluginId: "claim",
    limits: { maxUsd: "800", maxActions: 150, hours: 6 },
  };
}

type NewRunPart = Pick<RunsService, "options" | "plan" | "start" | "like">;

/** The new-run part of the stand-in runs; `started` puts the new run on the list. */
export function stubNewRun(dev: ScreenSelection, started: (row: RunRow) => void): NewRunPart {
  const waits = dev.screen === "run-new" && dev.extra.step === "preview" && dev.state === "loading";
  return {
    options: () => Promise.resolve(DEMO_RUN_OPTIONS),
    plan: (request) =>
      waits ? new Promise<RunPlan>(() => undefined) : Promise.resolve(planOf(request)),
    start: (request, limits, typed) => {
      const targets = planOf(request).targets.length;
      if (typed !== targets) return Promise.reject({ kind: "WrongCount" });
      const row = runRow(request, limits, targets);
      started(row);
      return Promise.resolve(row.id);
    },
    like: () => Promise.resolve(draftOf()),
  };
}
