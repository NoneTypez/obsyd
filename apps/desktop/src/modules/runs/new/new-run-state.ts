import type { RunLimitsInput, RunPluginOption, RunProjectOption } from "../../../core/runs-service";
import type { SelectOption } from "../../../ui/SelectMenu";

/** The five steps of the wizard (prototype `STEPS`). */
export const STEPS = ["project", "targets", "limits", "preview", "permit"] as const;
export type WizardStep = (typeof STEPS)[number];
export type StepState = "done" | "current" | "todo";

/** The limits as typed in the three fields. */
export interface LimitsForm {
  maxUsd: string;
  maxActions: string;
  hours: string;
}

/** A spend as plain decimal text shown as money of the screen's language (`$800`, `800 $`). */
export type Money = (plain: string) => string;

/** The limits the reference offers first ($800, 150 actions, 6 hours; ADR 0051). */
export function defaultLimits(money: Money): LimitsForm {
  return { maxUsd: money("800"), maxActions: "150", hours: "6" };
}
/** The ceiling of one run's spend, in whole dollars (`CEILING_USD` of the core). */
export const CEILING_USD = 5000;
const MAX_HOURS = 168;
/** «How many» left empty: every target. */
export const ALL_TARGETS = 4_294_967_295;

export type LimitIssue = "required" | "ceiling" | "invalid";

export interface LimitsCheck {
  issues: Partial<Record<keyof LimitsForm, LimitIssue>>;
  /** Any limit missing: the banner «Set all three limits» stands over the form. */
  missing: boolean;
  /** What the core gets, when every limit passes. */
  input: RunLimitsInput | null;
}

/**
 * A spend as plain decimal text (`6000`, `12.5`): null when nothing is typed, `invalid` when not above zero. Both
 * forms of the screen are read: `$6,000.50` and `6 000,5 $` (a comma before one or two last digits is the cents).
 */
export function parseUsd(text: string): string | null | "invalid" {
  const bare = text.replace(/[\s$]/g, "");
  const plain =
    /,\d{1,2}$/.test(bare) && !bare.includes(".") ? bare.replace(",", ".") : bare.replace(/,/g, "");
  if (plain === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return "invalid";
  return /[1-9]/.test(plain) ? plain.replace(/^0+(?=\d)/, "") : "invalid";
}

function cents(usd: string): bigint {
  const [whole = "0", fraction = ""] = usd.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function wholeIn(text: string, low: number, high: number): number | null | "invalid" {
  const plain = text.trim();
  if (plain === "") return null;
  if (!/^\d+$/.test(plain)) return "invalid";
  const value = Number(plain);
  return value >= low && value <= high ? value : "invalid";
}

/** Checks the three limits by the core's rules (`RunLimits::new`): all set, spend within the ceiling. */
export function checkLimits(form: LimitsForm): LimitsCheck {
  const issues: LimitsCheck["issues"] = {};
  const usd = parseUsd(form.maxUsd);
  const actions = wholeIn(form.maxActions, 1, ALL_TARGETS);
  const hours = wholeIn(form.hours, 1, MAX_HOURS);
  if (usd === null) issues.maxUsd = "required";
  else if (usd === "invalid") issues.maxUsd = "invalid";
  else if (cents(usd) > BigInt(CEILING_USD) * 100n) issues.maxUsd = "ceiling";
  if (actions === null) issues.maxActions = "required";
  else if (actions === "invalid") issues.maxActions = "invalid";
  if (hours === null) issues.hours = "required";
  else if (hours === "invalid") issues.hours = "invalid";
  const missing = Object.values(issues).includes("required");
  const ok = Object.keys(issues).length === 0;
  const input =
    ok && typeof usd === "string" && typeof actions === "number" && typeof hours === "number"
      ? { maxUsd: usd, maxActions: actions, hours }
      : null;
  return { issues, missing, input };
}

/** The fields of «New run like this»: the limits of that run. */
export function limitsFormOf(limits: RunLimitsInput, money: Money): LimitsForm {
  return {
    maxUsd: limits.maxUsd ? money(limits.maxUsd) : "",
    maxActions: limits.maxActions ? String(limits.maxActions) : "",
    hours: limits.hours ? String(limits.hours) : "",
  };
}

/** «How many»: empty takes every target, otherwise a whole number from 1; null when it is not one. */
export function countOf(text: string): number | null {
  const plain = text.trim();
  if (plain === "") return ALL_TARGETS;
  if (!/^\d+$/.test(plain)) return null;
  const value = Number(plain);
  return value >= 1 && value <= ALL_TARGETS ? value : null;
}

/** «claim v1.2.0». */
export function pluginLabel(plugin: RunPluginOption): string {
  return `${plugin.name} v${plugin.version}`;
}

/**
 * The plugins of the select: the project's own (its tasks use them) first, then the other enabled ones, then the
 * disabled ones, shown but not chosen (criterion 2).
 */
export function pluginChoices(
  project: RunProjectOption,
  plugins: readonly RunPluginOption[],
): SelectOption[] {
  const own = project.plugins
    .map((id) => plugins.find((p) => p.id === id))
    .filter((p): p is RunPluginOption => p !== undefined);
  const rest = plugins.filter((p) => !project.plugins.includes(p.id));
  const ordered = [...own.filter((p) => p.enabled), ...rest.filter((p) => p.enabled)];
  const off = [...own, ...rest].filter((p) => !p.enabled);
  return [...ordered, ...off].map((p) => ({
    value: p.id,
    label: pluginLabel(p),
    ...(p.enabled ? {} : { disabled: true }),
  }));
}

/** The plugin chosen with a project: its first that can be chosen. */
export function firstPlugin(
  project: RunProjectOption,
  plugins: readonly RunPluginOption[],
): string | null {
  return pluginChoices(project, plugins).find((choice) => !choice.disabled)?.value ?? null;
}

export function stepStates(current: WizardStep): { step: WizardStep; state: StepState }[] {
  const at = STEPS.indexOf(current);
  return STEPS.map((step, index) => ({
    step,
    state: index < at ? "done" : index === at ? "current" : "todo",
  }));
}
