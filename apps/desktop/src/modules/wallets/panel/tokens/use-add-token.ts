import { useEffect, useState } from "react";
import type { TokenNetwork, WalletsService } from "../../../../core/wallets-service";
import { useAlive } from "../../../../ui/useAlive";
import {
  type AddTokenFields,
  type AddTokenPhase,
  type AddTokenStart,
  contractOf,
} from "./add-token-state";

/**
 * The state of «Add token by contract»: the networks the core reads, the fields, the core's answer. Editing a
 * field drops the answer (it was about the old values); a success refreshes the wallet (`onAdded`).
 */
export function useAddToken(
  service: WalletsService,
  walletId: string,
  start: AddTokenStart | undefined,
  onAdded: () => void,
) {
  const alive = useAlive();
  const [networks, setNetworks] = useState<TokenNetwork[]>([]);
  const [fields, setFields] = useState<AddTokenFields>({
    network: start?.network ?? "",
    contract: start?.contract ?? "",
  });
  const [phase, setPhase] = useState<AddTokenPhase>(start?.phase ?? { kind: "form" });
  useEffect(() => {
    service.tokenNetworks().then(
      (list) => {
        if (!alive.current) return;
        setNetworks(list);
        setFields((old) => (old.network ? old : { ...old, network: list[0]?.network ?? "" }));
      },
      () => undefined,
    );
  }, [service]);
  const adding = phase.kind === "adding";
  const contract = contractOf(fields.contract);
  const edit = (name: keyof AddTokenFields, value: string) => {
    setFields((old) => ({ ...old, [name]: value }));
    setPhase({ kind: "form" });
  };
  const submit = () => {
    if (contract === null || fields.network === "" || adding) return;
    setPhase({ kind: "adding" });
    service.addToken(walletId, fields.network, contract).then(
      (added) => {
        if (!alive.current) return;
        setPhase({ kind: "added", name: added.name });
        onAdded();
      },
      (error: unknown) => alive.current && setPhase({ kind: "refused", error }),
    );
  };
  const ready = contract !== null && fields.network !== "";
  return { networks, fields, phase, adding, ready, edit, submit };
}
