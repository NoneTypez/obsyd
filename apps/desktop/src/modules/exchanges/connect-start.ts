import type { ExchangesPreset } from "../../core/stub/stub-exchanges";
import { refusalOf } from "./connect-state";
import type { ConnectPhase, ConnectStart } from "./use-connect";

type Preset = NonNullable<ExchangesPreset["connect"]>;

const PHASE: Record<Preset["step"], ConnectPhase> = {
  form: "form",
  checking: "checking",
  ok: "done",
  withdraw: "done",
  error: "failed",
};

/** Where a reference state opens the connect dialog: its fields, its step and the result of that step. */
export function startOf(preset: Preset): ConnectStart {
  const phase = PHASE[preset.step];
  const start: ConnectStart = { form: preset.form, phase };
  if (phase === "done") start.result = { id: "reference", rights: preset.rights };
  if (phase === "failed") start.refusal = refusalOf("InvalidKey");
  return start;
}
