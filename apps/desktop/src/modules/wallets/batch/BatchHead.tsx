import { useEffect, useState } from "react";
import type { BatchRequest } from "../../../core/batch-service";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { cls } from "../../../ui/cls";
import { useReadyHold } from "../../../ui/ReadySignal";
import { type StatusLine, statusLines } from "../../../ui/transfer/transfer-state";
import styles from "./Batch.module.css";

interface Head {
  exchange: string;
  line: StatusLine | null;
}

/** The transfer's name and how the core understands its amount, read the way the transfer dialog reads it. */
function useHead(request: BatchRequest): Head | null | undefined {
  const transfers = useService("transfers");
  const { lang } = useT();
  const [head, setHead] = useState<Head | null | undefined>(undefined);
  const key = JSON.stringify(request);
  useEffect(() => {
    const asked = JSON.parse(key) as BatchRequest;
    if (!transfers || asked.amount === "") return setHead(null);
    let live = true;
    const scope = {
      direction: asked.direction,
      exchange: asked.exchange,
      walletIds: asked.walletIds ?? null,
      accountId: asked.accountId ?? null,
    };
    const plan = { ...scope, token: asked.token, amount: asked.amount, roll: asked.roll };
    Promise.all([transfers.options(scope), transfers.plan(plan)]).then(
      ([options, planned]) => {
        const token = options.tokens.find((t) => t.key === asked.token);
        const exchange = options.exchanges.find((e) => e.id === asked.exchange)?.name ?? "";
        const line = token ? (statusLines(lang, asked.direction, token, planned)[0] ?? null) : null;
        if (live) setHead({ exchange, line });
      },
      () => live && setHead(null),
    );
    return () => {
      live = false;
    };
  }, [transfers, key, lang]);
  return head;
}

/** «Deposit to Binance» and «A random amount from 0.002 to 0.15 ETH for each wallet» (a batch of the dialog). */
export function BatchHead(props: { request: BatchRequest | null }) {
  const { t } = useT();
  const empty: BatchRequest = {
    direction: "deposit",
    exchange: "",
    walletIds: null,
    accountId: null,
    token: "",
    amount: "",
    roll: 1,
    limits: { maxUsd: "0", maxOperations: 1 },
  };
  const head = useHead(props.request ?? empty);
  useReadyHold(head === undefined);
  if (!head || !props.request) return null;
  const deposit = props.request.direction === "deposit";
  return (
    <div className={cls(styles.head)}>
      <h2 className={cls(styles.title)}>
        {t(deposit ? "tx.dep.title" : "tx.wd.title", { exchange: head.exchange })}
      </h2>
      {head.line ? <p className={cls(styles.muted)}>{t(head.line.key, head.line.vars)}</p> : null}
    </div>
  );
}
