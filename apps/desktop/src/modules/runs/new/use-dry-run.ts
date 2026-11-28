import { useEffect, useState } from "react";
import type { DryRunReport, RunRequest, RunsService } from "../../../core/runs-service";
import { useAlive } from "../../../ui/useAlive";

/** The trial of the preview: not asked, checking (the report once read), through, or broken off. */
export type DryState =
  | { kind: "off" }
  | { kind: "checking"; report: DryRunReport | null }
  | { kind: "ready"; report: DryRunReport }
  | { kind: "error" };

function stateOf(report: DryRunReport): DryState {
  if (report.going) return { kind: "checking", report };
  return report.finished ? { kind: "ready", report } : { kind: "error" };
}

/**
 * The trial of the plan while the preview shows it (RN03b, ADR 0088): started for the request, read again after each
 * target the core reports, stopped when the preview is left or the plan changes before it ends.
 */
export function useDryRun(service: RunsService, request: RunRequest | null) {
  const alive = useAlive();
  const key = request ? JSON.stringify(request) : null;
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; state: DryState } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the request; `attempt` checks again.
  useEffect(() => {
    if (!request || !key) return;
    let current = true;
    let trial: string | null = null;
    let ended = false;
    const show = (state: DryState) => {
      ended = state.kind !== "checking";
      if (current && alive.current) setAnswer({ key, state });
    };
    const read = (id: string) =>
      service.dryReport(id).then(
        (report) => show(stateOf(report)),
        () => show({ kind: "error" }),
      );
    setAnswer({ key, state: { kind: "checking", report: null } });
    const stop = service.onDryProgress((id) => id === trial && current && void read(id));
    service.dryRun(request).then(
      (id) => {
        trial = id;
        if (current) void read(id);
        else void service.cancelDry(id);
      },
      () => show({ kind: "error" }),
    );
    return () => {
      current = false;
      stop();
      if (trial && !ended) void service.cancelDry(trial);
    };
  }, [service, key, attempt, alive]);
  const state: DryState = !key
    ? { kind: "off" }
    : answer?.key === key
      ? answer.state
      : { kind: "checking", report: null };
  return { state, retry: () => setAttempt((n) => n + 1) };
}
