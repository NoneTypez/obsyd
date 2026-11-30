import { useCallback, useEffect, useRef, useState } from "react";
import type { ExportPlace, ExportReport, ExportSet } from "../../core/bindings";
import type { ExportService } from "../../core/export-service";
import { useReadyHold } from "../ReadySignal";
import {
  type ExportForm,
  type ExportScope,
  type ExportStart,
  exportRequest,
  initialForm,
} from "./export-state";
import { type ExportSummary, summarize } from "./export-summary";
import { type ExportData, useExportData } from "./use-export-data";

/** What the result step shows: the report of the core and what the window itself chose. */
export interface ExportOutcome {
  report: ExportReport;
  folder: boolean;
  sets: ExportSet[];
  /** The chosen columns of a single set, in the order of the file. */
  columns: string[];
}

/** `password`: the core refused the master password; `failed`: anything else (one catalog sentence). */
export type ExportProblem = "password" | "failed";

export interface ExportFlowOptions {
  start: ExportStart;
  scope?: ExportScope | undefined;
  /** For the stub reference states: export once the data is in (the `*-done` shots). */
  submitOnOpen?: boolean | undefined;
}

export interface ExportFlow {
  data: ExportData | "loading" | "failed";
  form: ExportForm | undefined;
  summary: ExportSummary | undefined;
  update: (change: (form: ExportForm) => ExportForm) => void;
  outcome: ExportOutcome | undefined;
  problem: ExportProblem | undefined;
  busy: boolean;
  submit: () => Promise<void>;
  /** Back to the start: called when the dialog opens again. */
  reset: () => void;
}

/** A refusal about the place means the core holds no matching place: pick it again next time. */
const PLACE_REFUSALS: unknown[] = ["NoPlace", "PlaceMismatch"];

/**
 * The export dialog's state and its one action. «Export» asks the core for the place first (the system dialog),
 * keeps it for the same sets while the core holds it (a wrong password does not ask again), then exports.
 */
export function useExportFlow(
  service: ExportService,
  options: ExportFlowOptions,
  word: string,
  open: boolean,
): ExportFlow {
  const [edited, setEdited] = useState<ExportForm>();
  const [periods, setPeriods] = useState<ExportForm["periods"]>({});
  const data = useExportData(service, options.scope, periods);
  const infos = typeof data === "object" ? data.infos : undefined;
  const [outcome, setOutcome] = useState<ExportOutcome>();
  const [problem, setProblem] = useState<ExportProblem>();
  const [busy, setBusy] = useState(false);
  const place = useRef<{ key: string; place: ExportPlace }>(undefined);
  const form = edited ?? (infos ? initialForm(infos, options.start) : undefined);
  useFollowPeriods(form, setPeriods);
  const summary = form && infos ? summarize(form, infos, options.scope, word) : undefined;

  const update = useCallback(
    (change: (current: ExportForm) => ExportForm) => {
      if (!form) return;
      setProblem(undefined);
      setEdited(change(form));
    },
    [form],
  );

  const submit = useCallback(async () => {
    if (!form || !summary?.canExport || busy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const chosen = await placeFor(service, form.chosen, place);
      if (!chosen) return;
      const gated = summary.gated > 0;
      const request = exportRequest(form, options.scope);
      const report = await service.run(
        request,
        gated ? form.password : null,
        gated ? form.word : null,
      );
      place.current = undefined;
      const first = form.chosen[0];
      const columns = first ? (form.columns[first] ?? []) : [];
      setOutcome({ report, folder: chosen.folder, sets: form.chosen, columns });
    } catch (error) {
      if (PLACE_REFUSALS.includes(error)) place.current = undefined;
      setProblem(error === "WrongPassword" ? "password" : "failed");
    } finally {
      setBusy(false);
    }
  }, [busy, form, options.scope, service, summary]);

  const reset = useCallback(() => {
    setEdited(undefined);
    setOutcome(undefined);
    setProblem(undefined);
  }, []);

  const pending = useAutoSubmit(options.submitOnOpen === true && open, summary, outcome, submit);
  useReadyHold(open && (data === "loading" || busy || pending));
  return { data, form, summary, update, outcome, problem, busy, submit, reset };
}

/** The preview follows the periods of the form (the first ones too, once the sets are known; L02). */
function useFollowPeriods(
  form: ExportForm | undefined,
  follow: (periods: ExportForm["periods"]) => void,
) {
  const key = JSON.stringify(form?.periods ?? {});
  useEffect(() => follow(JSON.parse(key)), [key, follow]);
}

/** The place the core holds for these sets, or a new one from the system dialog (`null` if it was closed). */
async function placeFor(
  service: ExportService,
  sets: ExportSet[],
  held: { current: { key: string; place: ExportPlace } | undefined },
): Promise<ExportPlace | null> {
  const key = sets.join(",");
  if (held.current?.key === key) return held.current.place;
  const picked = await service.pickPlace(sets);
  held.current = picked ? { key, place: picked } : undefined;
  return picked;
}

/** Exports once as soon as the form can go; returns whether that is still to come. */
function useAutoSubmit(
  enabled: boolean,
  summary: ExportSummary | undefined,
  outcome: ExportOutcome | undefined,
  submit: () => Promise<void>,
): boolean {
  const done = useRef(false);
  useEffect(() => {
    if (!enabled || done.current || !summary?.canExport) return;
    done.current = true;
    void submit();
  }, [enabled, summary, submit]);
  return enabled && outcome === undefined && !done.current;
}
