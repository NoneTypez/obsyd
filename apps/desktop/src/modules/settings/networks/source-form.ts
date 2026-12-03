import type { NetworkSource, SourceDraft } from "../../../core/settings-service";

/** Dots in place of a kept key: the window never has it (the reference shows 28). */
export const KEPT_MASK = "•".repeat(28);

export type SourceStep = "edit" | "checking" | "ok" | "fail";

export interface SourceForm {
  mode: "default" | "custom";
  url: string;
  key: string;
  /** The stored key stays: the field shows dots and the core is asked to keep it. */
  kept: boolean;
  step: SourceStep;
}

export function startForm(source: NetworkSource): SourceForm {
  return {
    mode: source.mode,
    url: source.rpcUrl ?? "",
    key: "",
    kept: source.keySet,
    step: "edit",
  };
}

/** A change of a field: a source checked before is checked again. */
export function edited(form: SourceForm, change: Partial<Omit<SourceForm, "step">>): SourceForm {
  return { ...form, ...change, step: "edit" };
}

/** What the core checks: `apiKey` `null` keeps the stored key, `""` drops it, text is the new key. */
export function draftOf(source: NetworkSource, form: SourceForm): SourceDraft {
  if (form.mode === "default") {
    return { network: source.network, mode: "default", rpcUrl: null, apiKey: null };
  }
  const apiKey = form.kept ? null : source.keySet || form.key !== "" ? form.key : null;
  return { network: source.network, mode: "custom", rpcUrl: form.url.trim(), apiKey };
}
