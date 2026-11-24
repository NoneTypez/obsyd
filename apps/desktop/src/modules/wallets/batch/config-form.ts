import { useEffect, useState } from "react";
import type { BatchRequest } from "../../../core/batch-service";
import { useService } from "../../../core/services";
import type { TransferOptions } from "../../../core/transfers-service";
import { useReadyHold } from "../../../ui/ReadySignal";

// The setup of a batch (B01): what its fields hold and the batch they describe; the core decides the rest.

/** What the setup fields hold: the reference's limits ([[0020]]: $5 000 and 20 operations). */
export interface ConfigForm {
  exchange: string;
  token: string | null;
  rule: "fixed" | "all";
  amount: string;
  maxUsd: string;
  maxOperations: string;
}

export const firstForm = (amount = ""): ConfigForm => ({
  exchange: "binance",
  token: null,
  rule: "fixed",
  amount,
  maxUsd: "$5,000",
  maxOperations: "20",
});

/** The batch the setup describes: a deposit of the chosen wallets to their own addresses on the exchange. */
export function requestOf(
  form: ConfigForm,
  walletIds: string[] | null,
  token: string,
): BatchRequest {
  return {
    direction: "deposit",
    exchange: form.exchange,
    walletIds,
    accountId: null,
    token,
    amount: form.rule === "all" ? "all" : form.amount.trim(),
    roll: 1,
    limits: {
      maxUsd: form.maxUsd.replace(/[^\d.]/g, ""),
      maxOperations: Number(form.maxOperations.replace(/\D/g, "")) || 0,
    },
  };
}

export function useDepositOptions(exchange: string, walletIds: string[] | null) {
  const transfers = useService("transfers");
  const [options, setOptions] = useState<TransferOptions | null>(null);
  const key = JSON.stringify([exchange, walletIds]);
  useEffect(() => {
    if (!transfers) return;
    let live = true;
    const [ex, ids] = JSON.parse(key) as [string, string[] | null];
    const scope = { direction: "deposit" as const, exchange: ex, walletIds: ids, accountId: null };
    transfers.options(scope).then(
      (found) => live && setOptions(found),
      () => live && setOptions(null),
    );
    return () => {
      live = false;
    };
  }, [transfers, key]);
  useReadyHold(transfers !== undefined && options === null);
  return options;
}
