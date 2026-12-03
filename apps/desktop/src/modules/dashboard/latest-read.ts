import { useEffect, useRef, useState } from "react";
import { useAlive } from "../../ui/useAlive";

export type Read<T> = { kind: "loading" } | { kind: "error" } | { kind: "ready"; value: T };

/** Reads `ask` again whenever `key` changes; only the answer to the latest question is kept. */
export function useLatestRead<T>(ask: (() => Promise<T>) | undefined, key: string): Read<T> {
  const alive = useAlive();
  const asked = useRef(0);
  const [state, setState] = useState<Read<T>>({ kind: "loading" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` names the question; `ask` is new each render.
  useEffect(() => {
    if (!ask) return;
    const mine = ++asked.current;
    // The last answer stays on the screen while the next one comes (no flash between periods).
    setState((last) => (last.kind === "ready" ? last : { kind: "loading" }));
    const keep = (next: Read<T>) => alive.current && mine === asked.current && setState(next);
    ask().then(
      (value) => keep({ kind: "ready", value }),
      () => keep({ kind: "error" }),
    );
  }, [key]);
  return state;
}
