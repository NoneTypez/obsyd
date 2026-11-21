import { useCallback, useEffect, useRef, useState } from "react";
import type { WalletsService } from "../../../core/wallets-service";

export type KeyStep =
  | { kind: "ask"; busy: boolean; error?: "password" | "failed" }
  | { kind: "shown"; id: number; value: string; left: number; total: number };

/** A reference state: the password of the stub and the seconds left the still shot shows. */
export interface KeyStart {
  password: string;
  shownFor: number;
}

const SECOND = 1000;

/**
 * «Show key» (W05, ADR 0046): the password goes to the core, the key lives in this state only and is dropped when
 * its time runs out, when the core says `RevealExpired` (a lock too) or when the dialog closes (the state goes
 * with it). A reference state reveals with the stub password and stands still at its seconds.
 */
export function useKeyReveal(props: {
  service: WalletsService | undefined;
  walletId: string;
  start?: KeyStart | undefined;
  onHidden: () => void;
}) {
  const { service, walletId, start, onHidden } = props;
  const [step, setStep] = useState<KeyStep>({ kind: "ask", busy: false });
  const hidden = useRef(onHidden);
  hidden.current = onHidden;
  const submit = useCallback(
    async (password: string, shownFor?: number) => {
      if (!service) return;
      setStep({ kind: "ask", busy: true });
      try {
        const shown = await service.revealKey(walletId, password);
        const left = shownFor ?? Math.round(shown.hideAfterMs / SECOND);
        setStep({ kind: "shown", id: shown.id, value: shown.value, left, total: left });
      } catch (error) {
        const reason = error === "WrongPassword" ? "password" : "failed";
        setStep({ kind: "ask", busy: false, error: reason });
      }
    },
    [service, walletId],
  );
  useEffect(() => {
    if (start) void submit(start.password, start.shownFor);
  }, [start, submit]);
  const shownId = step.kind === "shown" ? step.id : null;
  useEffect(() => {
    if (shownId === null || !service) return;
    return service.onRevealExpired((id) => {
      if (id === shownId) hidden.current();
    });
  }, [service, shownId]);
  useEffect(() => {
    if (shownId === null || start) return;
    const timer = setInterval(() => {
      setStep((now) => (now.kind === "shown" ? { ...now, left: now.left - 1 } : now));
    }, SECOND);
    return () => clearInterval(timer);
  }, [shownId, start]);
  useEffect(() => {
    if (step.kind === "shown" && step.left <= 0) hidden.current();
  }, [step]);
  return { step, submit };
}
