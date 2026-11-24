import type {
  BatchOpError,
  BatchOpState,
  BatchOpStatus,
  BatchPhase,
  BatchPreview,
  BatchRequest,
  BatchService,
  BatchState,
} from "../batch-service";
import { dynamicBatch, isDynamic, staticBatch } from "./batch-demo";
import type { ScreenSelection } from "./dev-params";
import { demoTransferWallets } from "./transfer-demo";

// The batch in the browser (B01): the reference's preview, dry run and queue (prototype screens/batch.js). Nothing
// is signed or sent; a started batch stands where the reference draws it running, a cancel cancels the rest, a
// resume confirms everything.

export type BatchStep = "config" | "preview" | "dryrun" | "queue";
const QUEUES = ["queue-running", "queue-partial", "queue-cancelled", "queue-done"] as const;
type QueueState = (typeof QUEUES)[number];

/** The batch screen of a reference state: the step, the queue's state, the open confirmation, the request. */
export interface BatchPreset {
  step: BatchStep;
  queue: QueueState | null;
  confirm: boolean;
  request: BatchRequest;
}

const isQueue = (state: string): state is QueueState =>
  (QUEUES as readonly string[]).includes(state);

export function batchRequestOf(extra: Record<string, string>): BatchRequest {
  return {
    direction: extra.dir === "withdraw" ? "withdraw" : "deposit",
    exchange: extra.ex ?? "binance",
    walletIds: extra.sel ? extra.sel.split(",") : null,
    accountId: extra.acc ?? null,
    token: extra.tok ?? "ETH",
    amount: extra.amt ?? "",
    roll: Number(extra.seed) || 1,
    limits: { maxUsd: "5000", maxOperations: 20 },
  };
}

export function batchPreset(selection: ScreenSelection): BatchPreset | undefined {
  if (selection.screen !== "batch") return undefined;
  const state = selection.state ?? "config";
  const queue = isQueue(state) ? state : null;
  const step: BatchStep = queue
    ? "queue"
    : state === "preview" || state === "dryrun"
      ? state
      : "config";
  const request = batchRequestOf(selection.extra);
  // The reference's setup names twelve chosen wallets.
  if (step === "config" && request.walletIds === null) {
    request.walletIds = demoTransferWallets()
      .slice(0, 12)
      .map((wallet) => wallet.id);
  }
  return { step, queue, confirm: selection.overlay === "batch-confirm", request };
}

/** The operations a dry run reports as failing: one past the middle, for three or more. */
const failing = (n: number) => (n >= 3 ? [Math.floor(n * 0.6)] : []);

/** The status of every operation per queue state, for any number of operations (screens/batch.js `queueSeq`). */
function sequence(state: QueueState, n: number): BatchOpStatus[] {
  const k = (fraction: number) => Math.max(0, Math.min(n - 1, Math.floor(n * fraction)));
  const out: BatchOpStatus[] = Array.from({ length: n }, () => "confirmed");
  if (state === "queue-running") {
    const at = Math.round(n * 0.58);
    for (let i = at; i < n; i++) out[i] = i === at ? "signing" : i === at + 1 ? "sent" : "queued";
  } else if (state === "queue-partial") {
    if (n >= 2) out[k(0.25)] = "failed";
    if (n >= 4) out[k(0.8)] = "failed";
  } else if (state === "queue-cancelled") {
    for (let i = Math.round(n * 0.45); i < n; i++) out[i] = "cancelled";
  }
  return out;
}

const PHASES: Record<QueueState, BatchPhase> = {
  "queue-running": "running",
  "queue-partial": "partial",
  "queue-cancelled": "cancelled",
  "queue-done": "done",
};

function stateOf(preview: BatchPreview, queue: QueueState): BatchState {
  const n = preview.ops.length;
  const statuses = sequence(queue, n);
  const firstFailed = statuses.indexOf("failed");
  const ops: BatchOpState[] = preview.ops.map((op, i) => {
    const status = statuses[i] ?? "queued";
    const error: BatchOpError | null =
      status === "failed" ? (i === firstFailed ? "unreachable" : "reverted") : null;
    return { walletId: op.walletId, status, error };
  });
  const done = statuses.filter((s) => s === "confirmed").length;
  const total = Number(preview.totalUsd.raw);
  const gas = Number(preview.feesUsd.raw);
  const spent = n === 0 ? 0 : Math.round(total * (done / n) + gas * (done / n));
  const limit = Math.max(500000, Math.round((total + gas) * 1.25));
  return {
    preview,
    ops,
    phase: PHASES[queue],
    spentUsd: { raw: String(spent), decimals: 2 },
    limitUsd: { raw: String(limit), decimals: 2 },
  };
}

const previewOf = (request: BatchRequest) =>
  isDynamic(request) ? dynamicBatch(request) : staticBatch(request);

export function createStubBatch(selection: ScreenSelection): BatchService {
  const preset = batchPreset(selection);
  let current: BatchState | null = preset?.queue
    ? stateOf(previewOf(preset.request), preset.queue)
    : null;
  const listeners = new Set<(state: BatchState) => void>();
  const tell = (state: BatchState) => {
    current = state;
    for (const listener of listeners) listener(state);
    return state;
  };
  return {
    preview: async (request) => previewOf(request),
    dryRun: async (request) => {
      const preview = previewOf(request);
      const fail = failing(preview.ops.length);
      const rows = preview.ops.map((op, i) => ({
        walletId: op.walletId,
        error: fail.includes(i) ? ("reverted" as const) : null,
      }));
      return { preview, rows };
    },
    start: async (request, typed) => {
      const preview = previewOf(request);
      if (typed !== preview.ops.length) throw "TypedMismatch";
      return tell(stateOf(preview, "queue-running"));
    },
    resume: async () => {
      if (!current) throw "NoBatch";
      return tell(stateOf(current.preview, "queue-done"));
    },
    cancel: async () => {
      if (current) tell(stateOf(current.preview, "queue-cancelled"));
    },
    state: async () => current,
    onProgress: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
