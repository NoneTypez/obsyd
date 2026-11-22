import { useRef, useState } from "react";
import type { ExchangesService } from "../../../core/exchanges-service";
import type { Refusal } from "../connect-state";
import type { ExchangeInfo } from "../exchanges-view";
import {
  canSend,
  EMPTY_SUB,
  keysRequest,
  type SubForm,
  type SubMode,
  subRefusal,
  subRequest,
} from "./sub-state";

/**
 * «Check key» of «Add subaccount keys» and «Change keys» (E03): one call stores and checks (Q73); an accepted key
 * closes the dialog. Closing while a new sub-account is checked forgets it when the answer comes.
 */
export function useSubaccount(props: {
  service: ExchangesService | undefined;
  info: ExchangeInfo;
  mode: SubMode;
  /** The account whose keys change («Change keys»). */
  id?: string | undefined;
  start?: Partial<SubForm> | undefined;
  onDone: () => void;
}) {
  const { service, info, mode } = props;
  const [form, setForm] = useState<SubForm>({ ...EMPTY_SUB, ...props.start });
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const closed = useRef(false);
  const ready = canSend(mode, form, info.passphrase);

  const edit = (field: keyof SubForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setRefusal(null);
  };

  const send = async () => {
    if (!service || !ready || busy) return;
    setBusy(true);
    try {
      if (mode === "add") {
        const added = await service.addSub(subRequest(info.id, form, info.passphrase));
        if (closed.current) await service.forget(added.id).catch(() => undefined);
      } else {
        await service.replaceKeys(keysRequest(props.id ?? "", form, info.passphrase));
      }
      if (!closed.current) props.onDone();
    } catch (error) {
      if (closed.current) return;
      setRefusal(subRefusal(error));
      setBusy(false);
    }
  };

  const cancel = () => {
    closed.current = true;
  };
  return { form, edit, busy, refusal, ready, send, cancel };
}
