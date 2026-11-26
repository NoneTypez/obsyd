import { useCallback, useEffect, useRef, useState } from "react";
import type { RevealedKey } from "../core/bindings";
import { useAlive } from "./useAlive";

export type RevealStep =
  | { kind: "ask"; busy: boolean; error?: "password" | "failed" }
  | { kind: "shown"; id: number; value: string; left: number; total: number };

/** A reference state: the password of the stub and the seconds left the still shot shows. */
export interface RevealStart {
  password: string;
  shownFor: number;
}

const SECOND = 1000;

/**
 * Showing a secret after the master password again: a wallet key (W05, ADR 0046) or the password or token of a
 * profile account (P04, ADR 0071). The value lives in this state only and is dropped when its time runs out, when
 * the core says `RevealExpired` with its id (a lock too) or when the dialog closes (the state goes with it). A
 * reference state reveals once with the stub password and stands still at its seconds.
 */
export function useSecretReveal(props: {
  /** Asks the core; `undefined` without a service. */
  reveal: ((password: string) => Promise<RevealedKey>) | undefined;
  onExpired: ((listener: (id: number) => void) => () => void) | undefined;
  start?: RevealStart | undefined;
  onHidden: () => void;
}) {
  const { start, onExpired } = props;
  const [step, setStep] = useState<RevealStep>({ kind: "ask", busy: false });
  const alive = useAlive();
  // The callers pass new functions on every render; the latest ones are read when needed.
  const latest = useRef(props);
  latest.current = props;
  const submit = useCallback(async (password: string, shownFor?: number) => {
    const { reveal } = latest.current;
    if (!reveal) return;
    setStep({ kind: "ask", busy: true });
    try {
      const shown = await reveal(password);
      if (!alive.current) return;
      const left = shownFor ?? Math.round(shown.hideAfterMs / SECOND);
      setStep({ kind: "shown", id: shown.id, value: shown.value, left, total: left });
    } catch (error) {
      if (!alive.current) return;
      const reason = error === "WrongPassword" ? "password" : "failed";
      setStep({ kind: "ask", busy: false, error: reason });
    }
  }, []);
  // StrictMode runs the effect twice; the reference state is revealed once.
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    void submit(start.password, start.shownFor);
  }, [start, submit]);
  const shownId = step.kind === "shown" ? step.id : null;
  useEffect(() => {
    if (shownId === null || !onExpired) return;
    return onExpired((id) => {
      if (id === shownId) latest.current.onHidden();
    });
  }, [onExpired, shownId]);
  useEffect(() => {
    if (shownId === null || start) return;
    const timer = setInterval(() => {
      setStep((now) => (now.kind === "shown" ? { ...now, left: now.left - 1 } : now));
    }, SECOND);
    return () => clearInterval(timer);
  }, [shownId, start]);
  useEffect(() => {
    if (step.kind === "shown" && step.left <= 0) latest.current.onHidden();
  }, [step]);
  return { step, submit };
}
