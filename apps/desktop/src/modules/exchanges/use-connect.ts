import { useRef, useState } from "react";
import type { ConnectedExchange, ExchangesService } from "../../core/exchanges-service";
import {
  type ConnectForm,
  canCheck,
  EMPTY_FORM,
  type Refusal,
  refusalOf,
  requestOf,
} from "./connect-state";
import type { ExchangeInfo } from "./exchanges-view";

export type ConnectPhase = "form" | "checking" | "done" | "failed";

/** Where a reference state opens the dialog: filled fields and the step with its result. */
export interface ConnectStart {
  form?: Partial<ConnectForm>;
  phase?: ConnectPhase;
  result?: ConnectedExchange;
  refusal?: Refusal;
}

/**
 * The connect dialog (EX-02, Q73): «Check key» is one call that stores, checks and removes on a refusal. Closing
 * after a good check forgets the account again; closing while the core checks forgets it when the answer comes.
 */
export function useConnect(
  service: ExchangesService | undefined,
  info: ExchangeInfo,
  label: string,
  start: ConnectStart = {},
) {
  const [form, setForm] = useState<ConnectForm>({ ...EMPTY_FORM, label, ...start.form });
  const [phase, setPhase] = useState<ConnectPhase>(start.phase ?? "form");
  const [result, setResult] = useState<ConnectedExchange | null>(start.result ?? null);
  const [refusal, setRefusal] = useState<Refusal | null>(start.refusal ?? null);
  const closed = useRef(false);
  const ready = canCheck(form, info.passphrase);

  const edit = (field: keyof ConnectForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (phase === "failed") setPhase("form");
  };

  const check = async () => {
    if (!service || !ready || phase === "checking") return;
    setPhase("checking");
    try {
      const done = await service.connect(requestOf(info.id, form, info.passphrase));
      if (closed.current) {
        await service.forget(done.id).catch(() => undefined);
        return;
      }
      setResult(done);
      setPhase("done");
    } catch (error) {
      if (closed.current) return;
      setRefusal(refusalOf(error));
      setPhase("failed");
    }
  };

  /** «Cancel», Esc or the scrim: nothing stays connected unless «Connect» was pressed. */
  const cancel = () => {
    closed.current = true;
    if (phase === "done" && result && service)
      void service.forget(result.id).catch(() => undefined);
  };

  return { form, edit, phase, result, refusal, ready, check, cancel };
}
