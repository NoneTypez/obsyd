import type {
  BatchOpError,
  BatchOpStatus,
  BatchSkipReason,
  BatchState,
} from "../../../core/batch-service";
import type { IconName } from "../../../ui/Icon";
import type { PillKind } from "../../../ui/Pill";

// What the batch screen says (B01): the words around what the core decided. Nothing here moves money or computes
// an amount: the operations, their amounts and statuses come from the `batch` contract.

export type BatchStep = "config" | "preview" | "dryrun" | "queue";
export const STEPS: BatchStep[] = ["config", "preview", "dryrun", "queue"];

/** The status pill of an operation in the queue (prototype screens/batch.js `qStatus`). */
export const PILLS: Record<BatchOpStatus, { kind?: PillKind; icon: IconName }> = {
  confirmed: { kind: "done", icon: "check" },
  sent: { kind: "run", icon: "send" },
  signing: { kind: "run", icon: "key" },
  queued: { icon: "clock" },
  failed: { kind: "failed", icon: "alert" },
  cancelled: { kind: "stopped", icon: "stop" },
};

/** Why an operation fails (a dry run) or failed (the queue), in catalog words; Q82 lists the near ones. */
export const ERROR_KEYS: Record<BatchOpError, string> = {
  lowGas: "wl.batch.skip.lowGas",
  lowBalance: "wl.batch.skip.lowBalance",
  reverted: "wl.err.gas",
  refused: "wl.err.gas",
  disabled: "tx.sub.notResponding",
  rejected: "ex.sell.err",
  unreachable: "rn.err.rpc",
  locked: "rn.status.stopped",
  limit: "rn.r.atLimit",
};

/** Why a wallet is left out of a batch. */
export const SKIP_KEYS: Record<BatchSkipReason, string> = {
  noAddress: "wl.batch.skip.noAddress",
  lowBalance: "wl.batch.skip.lowBalance",
  lowGas: "wl.batch.skip.lowGas",
  otherNetwork: "wl.batch.skip.noAddress",
  belowMinimum: "ex.sell.dust.min",
};

/** The steps of the stepper with their state for the current one. */
export function stepStates(current: BatchStep) {
  const at = STEPS.indexOf(current);
  return STEPS.map((step, i) => ({
    step,
    state: i < at ? ("done" as const) : i === at ? ("current" as const) : ("todo" as const),
  }));
}

/** The operations done (confirmed) and failed of a queue. */
export function queueCounts(state: BatchState) {
  const count = (status: BatchOpStatus) => state.ops.filter((op) => op.status === status).length;
  return { done: count("confirmed"), failed: count("failed"), total: state.ops.length };
}

/** The operations «Resume» or «Retry failed» would send again: the cancelled or the failed ones. */
export function leftOf(state: BatchState): number {
  const status: BatchOpStatus = state.phase === "partial" ? "failed" : "cancelled";
  return state.ops.filter((op) => op.status === status).length;
}

/** What spent of its limit the queue has, as a percentage for the meter. */
export function spentShare(state: BatchState): number {
  const spent = Number(state.spentUsd.raw) / 10 ** state.spentUsd.decimals;
  const limit = Number(state.limitUsd.raw) / 10 ** state.limitUsd.decimals;
  return limit > 0 ? Math.min(100, (spent / limit) * 100) : 0;
}

/** The catalog's «Send 12 transactions?» with the real number in place of the reference's example (Q82). */
export function confirmTitle(title: string, count: number): string {
  return title.replace("12", String(count));
}
