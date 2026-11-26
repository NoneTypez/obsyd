import { useState } from "react";
import { useAlive } from "../../../ui/useAlive";

export type ChangeStatus = "idle" | "busy" | "failed";

/**
 * One change of a project dialog: busy while the core works, then `onDone`; a refusal is handed to `refused`, which
 * says whether it took care of it (a field error), else the dialog shows the one failure line. Late answers of a
 * closed dialog are dropped.
 */
export function useChange() {
  const alive = useAlive();
  const [status, setStatus] = useState<ChangeStatus>("idle");
  const run = async (
    change: () => Promise<unknown>,
    onDone: () => void,
    refused: (error: unknown) => boolean = () => false,
  ) => {
    setStatus("busy");
    try {
      await change();
      if (alive.current) onDone();
    } catch (error) {
      if (!alive.current) return;
      setStatus(refused(error) ? "idle" : "failed");
    }
  };
  return { status, run };
}
