import { useState } from "react";
import type {
  DepositAddressList,
  DepositRow,
  DepositsService,
} from "../../../../core/deposits-service";
import { type AddressForm, chooseWallet, ready, startForm, toRequest } from "./address-form";
import { refusalText } from "./addresses-view";

/** The reference `addr-edit` dialog: its fields, and the owner it names in `addr-edit-dup`. */
export interface AddressPreset {
  form: AddressForm;
  takenBy?: string;
}

type Refusal = { key: string; vars: Record<string, string> } | null;

/**
 * The address dialog over the deposits service: «Save» sends the binding and the address; the core refuses one
 * bound to another wallet (`ex.ae.dup` names it under the field). Editing the address drops the refusal.
 */
export function useAddressDialog(props: {
  service: DepositsService | undefined;
  exchange: string;
  list: DepositAddressList;
  row?: DepositRow | undefined;
  preset?: AddressPreset | undefined;
  onSaved: () => void;
}) {
  const { list } = props;
  const [form, setForm] = useState<AddressForm>(
    () => props.preset?.form ?? startForm(list, props.row),
  );
  const taken = props.preset?.takenBy;
  const [refusal, setRefusal] = useState<Refusal>(
    taken === undefined ? null : refusalText({ reason: "Taken", wallet: taken }),
  );
  const [busy, setBusy] = useState(false);
  const change = (next: Partial<AddressForm>) => {
    setForm((now) => ({ ...now, ...next }));
    if (next.address !== undefined) setRefusal(null);
  };
  const save = async () => {
    if (!props.service || !ready(form)) return;
    setBusy(true);
    try {
      await props.service.set(props.exchange, toRequest(form));
      props.onSaved();
    } catch (reason) {
      setRefusal(refusalText(reason));
    } finally {
      setBusy(false);
    }
  };
  return {
    form,
    refusal,
    busy,
    canSave: ready(form) && refusal === null && !busy,
    change,
    chooseWallet: (walletId: string) => setForm((now) => chooseWallet(now, list, walletId)),
    save,
  };
}
