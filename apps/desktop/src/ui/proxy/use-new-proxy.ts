import { useCallback, useRef, useState } from "react";
import type { ProxiesService } from "../../core/proxies-service";
import { useAlive } from "../useAlive";
import {
  draftOf,
  EMPTY_PROXY,
  editOf,
  type ProxyFields,
  type ProxyPhase,
  type ProxyStart,
  typedPassword,
} from "./proxy-form";

/** «Edit proxy» (S03): the stored proxy and the fields it opens with. */
export interface ProxyEditing {
  id: string;
  fields: ProxyFields;
}

/**
 * The state of «New proxy» (P05): the fields, the check of the core, its result and the save. A working check is
 * kept by the core; editing a field, cancelling or closing during the check drops it there too, so «Save proxy»
 * always stores what was checked. With `editing` it is «Edit proxy» (S03): the same check of the edit, then its save.
 */
export function useNewProxy(
  service: ProxiesService,
  profileId: string | null,
  start: ProxyStart | undefined,
  onSaved: (proxyId: string) => void,
  editing?: ProxyEditing,
) {
  const [fields, setFields] = useState<ProxyFields>(
    start?.fields ?? editing?.fields ?? EMPTY_PROXY,
  );
  const [phase, setPhase] = useState<ProxyPhase>(start?.phase ?? { kind: "form" });
  const alive = useAlive();
  // «Cancel» while the core checks: the answer that comes after it is not for this dialog.
  const dropped = useRef(false);
  const changed = editing ? editOf(editing.id, fields) : null;
  const draft = editing ? null : draftOf(fields);
  const busy = phase.kind === "checking" || phase.kind === "saving";
  const edit = useCallback(
    (name: keyof ProxyFields, value: string) => {
      setFields((old) =>
        name === "password" ? { ...old, ...typedPassword(value) } : { ...old, [name]: value },
      );
      setPhase((old) => {
        if (old.kind === "ok") void service.forgetChecked();
        return { kind: "form" };
      });
    },
    [service],
  );
  const refused = (error: unknown) => alive.current && setPhase({ kind: "refused", error });
  const save = () => {
    setPhase({ kind: "saving" });
    const saved = editing
      ? service.saveEdit().then(() => editing.id)
      : service.saveChecked(profileId);
    saved.then((id) => alive.current && onSaved(id), refused);
  };
  const check = () => {
    const asked = changed ? service.checkEdit(changed) : draft ? service.checkNew(draft) : null;
    if (asked === null) return;
    setPhase({ kind: "checking" });
    asked.then((result) => {
      // Closed while the core checked: a proxy that worked is not kept for a «Save» that cannot come.
      if (!alive.current || dropped.current) {
        if (result.ok) void service.forgetChecked();
        return;
      }
      setPhase(result.ok ? { kind: "ok", replyMs: result.replyMs ?? 0 } : { kind: "failed" });
    }, refused);
  };
  const submit = () => {
    if (busy) return;
    if (phase.kind === "ok") save();
    else check();
  };
  /** «Cancel»: a working check that was not saved is dropped in the core. */
  const forget = () => {
    dropped.current = true;
    if (phase.kind === "ok") void service.forgetChecked();
  };
  return { fields, phase, edit, submit, forget, busy, ready: (changed ?? draft) !== null };
}
