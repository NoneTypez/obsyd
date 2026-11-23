import { useEffect, useState } from "react";
import type { SpotService } from "../../../../core/spot-service";
import {
  canPlace,
  fieldsOf,
  type OrderFields,
  type OrderPhase,
  type OrderStart,
  type QuoteState,
  requestOf,
} from "./order-state";

/** How long typing must pause before the core is asked for the estimate (each one asks the exchange). */
export const QUOTE_DELAY_MS = 400;

/** The estimate of the form as typed, asked again after each pause in typing; a reference state keeps its own
 * figures until the first edit. */
function useQuote(service: SpotService, fields: OrderFields, edited: boolean, start?: OrderStart) {
  const [quote, setQuote] = useState<QuoteState>(
    start ? { kind: "ready", quote: start.quote } : { kind: "none" },
  );
  const request = requestOf(fields);
  const key = request ? JSON.stringify(request) : "";
  useEffect(() => {
    if (!edited && start) return;
    if (!key) {
      setQuote({ kind: "none" });
      return;
    }
    setQuote({ kind: "loading" });
    let live = true;
    const timer = setTimeout(() => {
      service.quote(JSON.parse(key)).then(
        (ready) => live && setQuote({ kind: "ready", quote: ready }),
        (error: unknown) => live && setQuote({ kind: "failed", error }),
      );
    }, QUOTE_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [service, key, edited, start]);
  return quote;
}

/**
 * «Spot order» (EX-10, E07): the fields, the estimate of the core, «Place order» and its result. Editing drops a
 * refusal; nothing goes while the form is incomplete or the account cannot cover it.
 */
export function useOrder(service: SpotService, initial: OrderFields, start?: OrderStart) {
  const [fields, setFields] = useState<OrderFields>(start ? fieldsOf(start.fields) : initial);
  const [edited, setEdited] = useState(false);
  const [phase, setPhase] = useState<OrderPhase>(
    start?.done ? { kind: "done", filled: true } : { kind: "form" },
  );
  const quote = useQuote(service, fields, edited, start);
  const edit = (next: OrderFields) => {
    setFields(next);
    setEdited(true);
    if (phase.kind === "refused") setPhase({ kind: "form" });
  };
  const submit = async () => {
    const request = requestOf(fields);
    if (!request || !canPlace(fields, quote, phase)) return;
    setPhase({ kind: "placing" });
    try {
      const placed = await service.place(request);
      setPhase({ kind: "done", filled: placed.filled });
    } catch (error) {
      setPhase({ kind: "refused", error });
    }
  };
  return { fields, edit, quote, phase, submit, ready: canPlace(fields, quote, phase) };
}
