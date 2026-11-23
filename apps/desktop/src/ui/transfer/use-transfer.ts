import { useEffect, useState } from "react";
import type {
  TransferDirection,
  TransferOptions,
  TransferPlan,
  TransferPlanRequest,
  TransferScope,
  TransfersService,
  TransferToken,
} from "../../core/transfers-service";
import { useReadyHold } from "../ReadySignal";

/** How long typing must pause before the core is asked how the amount is understood. */
export const PLAN_DELAY_MS = 400;

/** What the person chose in the dialog; `null` leaves the choice to the core (the main account, the first token). */
export interface TransferChoice {
  exchange: string;
  accountId: string | null;
  token: string | null;
  amount: string;
}

/** A reference state: the amount, the token and the account the dialog opens with. */
export type TransferStart = Partial<Pick<TransferChoice, "accountId" | "token" | "amount">>;

export type OptionsLoad =
  | { kind: "loading" }
  | { kind: "ready"; options: TransferOptions }
  | { kind: "failed" };

/** How the typed amount stands: nothing typed, the core is asked, its plan, or its refusal. */
export type PlanState =
  | { kind: "none" }
  | { kind: "asking" }
  | { kind: "planned"; plan: TransferPlan }
  | { kind: "refused"; error: unknown };

/** What the dialog offers for the exchange and the paying account; the last answer stays while the next loads. */
function useOptions(service: TransfersService, scope: TransferScope): OptionsLoad {
  const [load, setLoad] = useState<OptionsLoad>({ kind: "loading" });
  const key = JSON.stringify(scope);
  useEffect(() => {
    let live = true;
    service.options(JSON.parse(key) as TransferScope).then(
      (options) => live && setLoad({ kind: "ready", options }),
      () => live && setLoad({ kind: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [service, key]);
  return load;
}

/** The plan of the request as typed, asked again after each pause in typing; none for an empty amount. */
function usePlan(service: TransfersService, request: TransferPlanRequest | null): PlanState {
  const [state, setState] = useState<PlanState>({ kind: "none" });
  const key = request ? JSON.stringify(request) : "";
  useEffect(() => {
    if (!key) {
      setState({ kind: "none" });
      return;
    }
    setState({ kind: "asking" });
    let live = true;
    const timer = setTimeout(() => {
      service.plan(JSON.parse(key) as TransferPlanRequest).then(
        (plan) => live && setState({ kind: "planned", plan }),
        (error: unknown) => live && setState({ kind: "refused", error }),
      );
    }, PLAN_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [service, key]);
  return state;
}

export interface TransferFlow {
  choice: TransferChoice;
  choose: (change: Partial<TransferChoice>) => void;
  load: OptionsLoad;
  /** The chosen token: the one of the choice, else the first the core offers. */
  token: TransferToken | undefined;
  plan: PlanState;
  /** The key of the paying account may not withdraw: known from the stored rights, or said by the exchange. */
  noRight: boolean;
  /** «Review transfers» can go on. */
  ready: boolean;
}

/**
 * The transfer dialog (EX-08, EX-09; E06): what the core offers for the exchange and the account, and how it
 * understands the amount as typed. A key without the withdrawal right is known before the core is asked for a plan.
 */
export function useTransfer(
  service: TransfersService,
  direction: TransferDirection,
  exchange: string,
  walletIds: string[] | undefined,
  start?: TransferStart,
): TransferFlow {
  const [choice, setChoice] = useState<TransferChoice>({
    exchange,
    accountId: start?.accountId ?? null,
    token: start?.token ?? null,
    amount: start?.amount ?? "",
  });
  const scope: TransferScope = {
    direction,
    exchange: choice.exchange,
    walletIds: walletIds ?? null,
    accountId: choice.accountId,
  };
  const load = useOptions(service, scope);
  const options = load.kind === "ready" ? load.options : undefined;
  const token = options?.tokens.find((t) => t.key === choice.token) ?? options?.tokens[0];
  const refusedByRights = options?.withdrawRight === false;
  const asks = token && choice.amount.trim() !== "" && !refusedByRights && options?.supported;
  const request: TransferPlanRequest | null = asks
    ? { ...scope, accountId: options.accountId, token: token.key, amount: choice.amount, roll: 1 }
    : null;
  const plan = usePlan(service, request);
  useReadyHold(load.kind === "loading" || plan.kind === "asking");
  const refusedByExchange = plan.kind === "refused" && plan.error === "NoWithdrawRight";
  return {
    choice,
    choose: (change) => setChoice((current) => ({ ...current, ...change })),
    load,
    token,
    plan,
    noRight: refusedByRights || refusedByExchange,
    ready: plan.kind === "planned" && plan.plan.valid,
  };
}
