import { useCallback, useEffect, useRef, useState } from "react";
import type { EvmService } from "../../core/evm-service";
import { EMPTY_FIELDS, type EvmFields, type EvmPhase, type EvmStart, networkOf } from "./evm-form";

/**
 * The state of «Add EVM network»: the fields, the check of the core and its result. Editing a field drops the
 * result (it was about the old values); nothing is sent while the fields are out of the core's rules.
 */
export function useAddEvm(service: EvmService, start: EvmStart | undefined) {
  const [fields, setFields] = useState<EvmFields>(start?.fields ?? EMPTY_FIELDS);
  const [phase, setPhase] = useState<EvmPhase>(start?.phase ?? { kind: "form" });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const network = networkOf(fields);
  const checking = phase.kind === "checking";
  const edit = useCallback((name: keyof EvmFields, value: string) => {
    setFields((old) => ({ ...old, [name]: value }));
    setPhase({ kind: "form" });
  }, []);
  const submit = () => {
    if (network === null || checking) return;
    setPhase({ kind: "checking" });
    service.add(network).then(
      () => alive.current && setPhase({ kind: "added" }),
      (error: unknown) => alive.current && setPhase({ kind: "refused", error }),
    );
  };
  return { fields, phase, edit, submit, checking, ready: network !== null };
}
