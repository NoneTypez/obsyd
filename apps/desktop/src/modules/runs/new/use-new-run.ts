import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type {
  RunDraft,
  RunOptions,
  RunPlan,
  RunProjectOption,
  RunRequest,
  RunsService,
  TargetsOn,
} from "../../../core/runs-service";
import type { RunNewPreset } from "../../../core/stub/stub-run-new";
import { useAlive } from "../../../ui/useAlive";
import {
  checkLimits,
  countOf,
  DEFAULT_LIMITS,
  firstPlugin,
  type LimitsCheck,
  type LimitsForm,
  limitsFormOf,
  type WizardStep,
} from "./new-run-state";

/** What the person chose so far; `pluginId` null takes the project's first plugin that can be chosen. */
export interface Draft {
  projectId: string | null;
  pluginId: string | null;
  on: TargetsOn;
  groupId: string | null;
  count: string;
  limits: LimitsForm;
}

/** How the wizard opens: the first step, a reference state, or «New run like this» of a run. */
export interface NewRunStart {
  step: WizardStep;
  draft: Draft;
  like: string | null;
  permit: boolean;
}

const EMPTY: Draft = {
  projectId: null,
  pluginId: null,
  on: "profiles",
  groupId: null,
  count: "",
  limits: DEFAULT_LIMITS,
};

const EMPTY_LIMITS: LimitsForm = { maxUsd: "", maxActions: "", hours: "" };

export function startOf(state: unknown, preset: RunNewPreset | undefined): NewRunStart {
  const like = (state as { like?: string } | null)?.like ?? null;
  if (like) return { step: "limits", draft: EMPTY, like, permit: false };
  if (!preset) return { step: "project", draft: EMPTY, like: null, permit: false };
  const limits =
    preset.limits === "empty"
      ? EMPTY_LIMITS
      : preset.limits === "ceiling"
        ? { ...DEFAULT_LIMITS, maxUsd: "$6,000" }
        : DEFAULT_LIMITS;
  return {
    step: preset.step,
    draft: { ...EMPTY, projectId: preset.projectId, limits },
    like: null,
    permit: preset.permit,
  };
}

function draftOf(like: RunDraft): Draft {
  return {
    ...EMPTY,
    projectId: like.projectId,
    pluginId: like.pluginId,
    limits: limitsFormOf(like.limits),
  };
}

type Load<T> = { kind: "loading" } | { kind: "ready"; value: T } | { kind: "error" };

/** The choices of the wizard, and the draft of «New run like this» when it opened so. */
function useOptions(service: RunsService, like: string | null, onLike: (draft: Draft) => void) {
  const alive = useAlive();
  const [load, setLoad] = useState<Load<RunOptions>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks again on «Retry»; `onLike` is stable.
  useEffect(() => {
    setLoad({ kind: "loading" });
    const asked = Promise.all([service.options(), like ? service.like(like) : null]);
    asked.then(
      ([options, draft]) => {
        if (!alive.current) return;
        if (draft) onLike(draftOf(draft));
        setLoad({ kind: "ready", value: options });
      },
      () => alive.current && setLoad({ kind: "error" }),
    );
  }, [service, like, attempt, alive]);
  return { load, retry: () => setAttempt((n) => n + 1) };
}

/** The plan of the targets for the request; a newer request drops an older answer. */
function usePlan(service: RunsService, request: RunRequest | null) {
  const alive = useAlive();
  const key = request ? JSON.stringify(request) : null;
  const [answer, setAnswer] = useState<{ key: string; load: Load<RunPlan> } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the request.
  useEffect(() => {
    if (!request || !key) return;
    let current = true;
    service.plan(request).then(
      (plan) =>
        current && alive.current && setAnswer({ key, load: { kind: "ready", value: plan } }),
      () => current && alive.current && setAnswer({ key, load: { kind: "error" } }),
    );
    return () => {
      current = false;
    };
  }, [service, key, alive]);
  if (!key) return null;
  return answer?.key === key ? answer.load : ({ kind: "loading" } as const);
}

function requestOf(draft: Draft, plugin: string | null): RunRequest | null {
  const count = countOf(draft.count);
  if (!draft.projectId || !plugin || count === null) return null;
  const groupId = draft.on === "profiles" ? draft.groupId : null;
  return { projectId: draft.projectId, pluginId: plugin, on: draft.on, groupId, count };
}

export interface NewRunFlow {
  options: Load<RunOptions>;
  retry: () => void;
  step: WizardStep;
  go: (step: WizardStep) => void;
  draft: Draft;
  set: (change: Partial<Draft>) => void;
  project: RunProjectOption | null;
  plugin: string | null;
  request: RunRequest | null;
  plan: Load<RunPlan> | null;
  limits: LimitsCheck;
  permit: boolean;
  setPermit: (open: boolean) => void;
  failed: boolean;
  start: (typed: number) => void;
}

/** The first plan fills an empty «How many» with the number of targets, as the reference shows it. */
function useFirstCount(plan: Load<RunPlan> | null, draft: Draft, set: (c: Partial<Draft>) => void) {
  const [filled, setFilled] = useState(draft.count !== "");
  useEffect(() => {
    if (filled || plan?.kind !== "ready") return;
    setFilled(true);
    if (draft.count === "") set({ count: String(plan.value.targets.length) });
  }, [filled, plan, draft.count, set]);
}

function useStart(service: RunsService, request: RunRequest | null, limits: LimitsCheck) {
  const navigate = useNavigate();
  const alive = useAlive();
  const [failed, setFailed] = useState(false);
  const start = (typed: number) => {
    if (!request || !limits.input) return;
    setFailed(false);
    service.start(request, limits.input, typed).then(
      () => alive.current && navigate("/runs"),
      () => alive.current && setFailed(true),
    );
  };
  return { failed, start };
}

/** The wizard's state: the choices, the step, the plan of the targets, the limits and the start. */
export function useNewRun(service: RunsService, opened: NewRunStart): NewRunFlow {
  const [step, go] = useState<WizardStep>(opened.step);
  const [draft, setDraft] = useState<Draft>(opened.draft);
  const [permit, setPermit] = useState(opened.permit);
  const set = useCallback((change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change })), []);
  const { load: options, retry } = useOptions(service, opened.like, setDraft);
  const ready = options.kind === "ready" ? options.value : null;
  const project = ready?.projects.find((p) => p.id === draft.projectId) ?? null;
  const plugin = draft.pluginId ?? (project && ready ? firstPlugin(project, ready.plugins) : null);
  const request = useMemo(() => requestOf(draft, plugin), [draft, plugin]);
  const plan = usePlan(service, step === "project" ? null : request);
  useFirstCount(plan, draft, set);
  const limits = useMemo(() => checkLimits(draft.limits), [draft.limits]);
  const { failed, start } = useStart(service, request, limits);
  return {
    ...{ options, retry, step, go, draft, set, project, plugin, request, plan, limits },
    ...{ permit, setPermit, failed, start },
  };
}
