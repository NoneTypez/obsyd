import { useCallback, useEffect, useState } from "react";
import type {
  BatchDryRun,
  BatchPreview,
  BatchRequest,
  BatchService,
  BatchState,
} from "../../../core/batch-service";
import { useReadyHold } from "../../../ui/ReadySignal";
import type { BatchStep } from "./batch-view";

/** Where the screen opens: the step, the batch it is about, an open confirmation, a stored queue to show. */
export interface BatchStart {
  step: BatchStep;
  request: BatchRequest | null;
  confirm?: boolean;
  /** The chosen wallets of the setup step (the wallets screen's «Batch send»). */
  walletIds?: string[] | null;
  /** What the setup fields hold first (a reference state). */
  amount?: string;
}

/** What «Send» confirms: how many operations, and whether it resumes the stored queue. */
export interface Confirm {
  count: number;
  resume: boolean;
}

export interface BatchModel {
  step: BatchStep;
  request: BatchRequest | null;
  preview?: BatchPreview | undefined;
  dry?: BatchDryRun | undefined;
  state?: BatchState | undefined;
  /** The core's refusal of the last call. */
  error?: unknown;
  confirm: Confirm | null;
  /** «Send» was pressed and the core has not answered yet: the queue comes with the progress. */
  sending?: boolean;
}

export interface BatchFlow extends BatchModel {
  toPreview: (request: BatchRequest) => void;
  toDryRun: () => void;
  back: () => void;
  reroll: () => void;
  askConfirm: (confirm: Confirm) => void;
  closeConfirm: () => void;
  send: (typed: number) => void;
  cancel: () => void;
}

function firstModel(start: BatchStart): BatchModel {
  return { step: start.step, request: start.request, confirm: null };
}

/** Reads what the step shows from the core when it is not there yet. */
function useLoad(service: BatchService, model: BatchModel, set: (m: Partial<BatchModel>) => void) {
  const { step, request } = model;
  const missing =
    (step === "preview" && !model.preview) ||
    (step === "dryrun" && !model.dry) ||
    (step === "queue" && !model.state && !model.sending);
  useEffect(() => {
    if (!missing || model.error !== undefined) return;
    let live = true;
    const done = (change: Partial<BatchModel>) => live && set(change);
    const fail = (error: unknown) => live && set({ error });
    if (step === "preview" && request) {
      service.preview(request).then((preview) => done({ preview }), fail);
    } else if (step === "dryrun" && request) {
      service.dryRun(request).then((dry) => done({ dry, preview: dry.preview }), fail);
    } else if (step === "queue") {
      service.state().then((state) => done(state ? { state } : { error: "NoBatch" }), fail);
    }
    return () => {
      live = false;
    };
  }, [service, step, request, missing, model.error, set]);
  return missing && model.error === undefined;
}

/**
 * The batch screen (WL-10; B01, ADR 0067): setup → preview → dry run → queue over the `batch` contract. The preview
 * and the dry run are read from the core; «Send» confirms the number of operations and starts the queue, whose
 * statuses come with `onProgress`; «Cancel batch» stops it; «Resume» and «Retry failed» confirm what is left.
 */
export function useBatch(service: BatchService, start: BatchStart): BatchFlow {
  const [model, setModel] = useState<BatchModel>(() => firstModel(start));
  const set = useCallback((change: Partial<BatchModel>) => {
    setModel((current) => ({ ...current, ...change }));
  }, []);
  const loading = useLoad(service, model, set);
  useReadyHold(loading);
  useEffect(() => service.onProgress((state) => set({ state })), [service, set]);
  const [opened, setOpened] = useState(start.confirm === true);
  useEffect(() => {
    if (!opened || !model.dry) return;
    setOpened(false);
    set({ confirm: { count: model.dry.preview.ops.length, resume: false } });
  }, [opened, model.dry, set]);
  const go = (step: BatchStep, change: Partial<BatchModel> = {}) =>
    set({ step, error: undefined, confirm: null, ...change });
  const send = (typed: number) => {
    const resume = model.confirm?.resume === true;
    const request = model.request;
    go("queue", { state: model.state, sending: true });
    const started = resume || !request ? service.resume(typed) : service.start(request, typed);
    started.then(
      (state) => set({ state, sending: false }),
      (error: unknown) => set({ error, sending: false }),
    );
  };
  return {
    ...model,
    toPreview: (request) => go("preview", { request, preview: undefined, dry: undefined }),
    toDryRun: () => go("dryrun", { dry: undefined }),
    back: () => go(model.step === "dryrun" ? "preview" : "config"),
    reroll: () => {
      if (model.request) {
        const request = { ...model.request, roll: model.request.roll + 1 };
        go("preview", { request, preview: undefined, dry: undefined });
      }
    },
    askConfirm: (confirm) => set({ confirm }),
    closeConfirm: () => set({ confirm: null }),
    send,
    cancel: () => void service.cancel(),
  };
}
