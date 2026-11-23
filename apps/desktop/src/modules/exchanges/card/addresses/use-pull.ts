import { useEffect, useRef, useState } from "react";
import type { DepositsService, PullReport } from "../../../../core/deposits-service";

/** Where «Pull via API» is: asking the accounts, the result, an exchange without the read, a refusal. */
export type PullStep =
  | { kind: "loading"; done: number; total: number }
  | { kind: "done"; report: PullReport }
  | { kind: "unsupported" }
  | { kind: "failed" };

/** Runs the pull once the dialog opens; the core goes on if the dialog closes (it writes only own addresses). */
export function usePull(
  service: DepositsService | undefined,
  exchange: string,
  onPulled: () => void,
) {
  const [step, setStep] = useState<PullStep>({ kind: "loading", done: 0, total: 0 });
  const alive = useRef(true);
  const pulled = useRef(onPulled);
  pulled.current = onPulled;
  useEffect(() => {
    alive.current = true;
    if (!service) return;
    const stop = service.onPullProgress((done, total) => {
      if (alive.current)
        setStep((now) => (now.kind === "loading" ? { kind: "loading", done, total } : now));
    });
    service.pull(exchange).then(
      (report) => {
        if (alive.current) setStep({ kind: "done", report });
        pulled.current();
      },
      (reason: unknown) => {
        if (alive.current)
          setStep({ kind: reason === "PullUnsupported" ? "unsupported" : "failed" });
      },
    );
    return () => {
      alive.current = false;
      stop();
    };
  }, [service, exchange]);
  return step;
}
