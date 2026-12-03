import { useCallback, useEffect, useState } from "react";
import { useService } from "../../core/services";
import { useReadyHold } from "../../ui/ReadySignal";
import { useAlive } from "../../ui/useAlive";

export type Read<T> = { kind: "loading" } | { kind: "error" } | { kind: "ready"; value: T };

/** Reads what a settings tab shows once and again on `reload`; the ready signal waits for the first answer. */
export function useSettingsRead<T>(read: (() => Promise<T>) | undefined): {
  state: Read<T>;
  reload: () => void;
} {
  const alive = useAlive();
  const [state, setState] = useState<Read<T>>({ kind: "loading" });
  const [round, setRound] = useState(0);
  // The reference's loading state never answers: it is shot as it stands.
  const still = useService("dev")?.state === "loading";
  useReadyHold(state.kind === "loading" && read !== undefined && !still);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` asks again; `read` is a new function each render.
  useEffect(() => {
    if (!read) return;
    read().then(
      (value) => alive.current && setState({ kind: "ready", value }),
      () => alive.current && setState({ kind: "error" }),
    );
  }, [round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return { state, reload };
}
