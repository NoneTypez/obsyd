import { useCallback, useEffect, useRef, useState } from "react";
import type { PluginInstalled, PluginsService } from "../../../core/plugins-service";
import type { InstallStart } from "../../../core/stub/stub-plugins";
import { useAlive } from "../../../ui/useAlive";
import { afterCheck, expectedOf, type InstallStep } from "./install-state";

export interface Start {
  step: InstallStart;
  expected: string;
}

/**
 * The wizard over the core: choose (the core's dialog; a closed one changes nothing), check with the expected
 * hash, trust, install. A refusal of the core other than a changed folder keeps the step with one line of text.
 */
export function useInstall(
  service: PluginsService | undefined,
  onInstalled: (done: PluginInstalled) => void,
) {
  const [step, setStep] = useState<InstallStep>({ kind: "pick" });
  const alive = useAlive();

  const pick = useCallback(async () => {
    if (!service) return undefined;
    try {
      const folder = await service.pickFolder();
      if (folder && alive.current) setStep({ kind: "picked", folder, expected: "" });
      return folder ?? undefined;
    } catch {
      if (alive.current) setStep({ kind: "pick", failed: true });
      return undefined;
    }
  }, [service]);

  const check = useCallback(
    async (folder: Extract<InstallStep, { kind: "picked" }>["folder"], expected: string) => {
      const valid = expectedOf(expected);
      if (!service || !valid.ok) return;
      setStep({ kind: "checking", folder, expected });
      try {
        const answer = await service.check(valid.value);
        if (alive.current) setStep(afterCheck(folder, expected, answer));
      } catch {
        if (alive.current) setStep({ kind: "picked", folder, expected, failed: true });
      }
    },
    [service],
  );

  const install = async () => {
    if (!service || step.kind !== "confirm" || !step.trusted || step.busy) return;
    const confirm = step;
    setStep({ ...confirm, busy: true, failed: false });
    try {
      const done = await service.install();
      if (alive.current) onInstalled(done);
    } catch (refusal) {
      if (!alive.current) return;
      if (refusal === "Changed")
        setStep({ kind: "error", folder: confirm.folder, problems: [], changed: true });
      else setStep({ ...confirm, busy: false, failed: true });
    }
  };

  return {
    step,
    pick,
    check,
    install,
    setExpected: (expected: string) => step.kind === "picked" && setStep({ ...step, expected }),
    setTrusted: (trusted: boolean) => step.kind === "confirm" && setStep({ ...step, trusted }),
    again: () => setStep({ kind: "pick" }),
  };
}

/** A reference state walks the wizard to its step once: choose, then check with the typed hash. */
export function useStart(flow: ReturnType<typeof useInstall>, start: Start | undefined) {
  const walked = useRef(false);
  const { pick, check } = flow;
  useEffect(() => {
    if (!start || start.step === "pick" || walked.current) return;
    walked.current = true;
    void (async () => {
      const folder = await pick();
      if (folder && start.step !== "picked") await check(folder, start.expected);
    })();
  }, [start, pick, check]);
}

/** Whether the wizard stands on the step a reference state asks for (the tools wait for it). */
export function reached(start: Start | undefined, step: InstallStep): boolean {
  if (!start || start.step === "pick") return true;
  return step.kind === start.step;
}
