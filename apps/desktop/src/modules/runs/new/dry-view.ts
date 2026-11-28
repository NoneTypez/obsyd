// The panel «Dry run» of the preview (RN03b, ADR 0088), as pure functions over the core's report: a target's exact
// estimate once it is checked, how many pass, how far the check is, and the targets with a problem named in the
// words of the catalog (the balance below the estimate, the node, the proxy, any other failure).

import { shortAddress } from "../../../core/format";
import type { DryRunReport, RunPlan } from "../../../core/runs-service";
import type { UsdAmount } from "../../../core/wallets-service";

/** The estimate of the target with this address; none until it is checked. */
export function estimateOf(report: DryRunReport | null, address: string): UsdAmount | null {
  return report?.targets.find((target) => target.address === address)?.spend ?? null;
}

/** The targets that pass the check: the plugin finished and the wallet holds what it needs. */
export function passedOf(report: DryRunReport): number {
  return report.targets.filter((target) => target.outcome === "passed").length;
}

/** How far the check is, in percent. */
export function percentOf(report: DryRunReport): number {
  return report.total === 0 ? 0 : (report.done * 100) / report.total;
}

export interface DryProblem {
  name: string;
  /** The catalog key of the reason. */
  key: string;
}

const REASONS: Record<string, string> = { rpc: "rn.err.rpc", proxy: "rn.err.proxy" };

/** The targets that will not pass, in the order of the trial, named as the plan names them. */
export function problemsOf(report: DryRunReport, plan: RunPlan): DryProblem[] {
  const names = new Map(plan.targets.map((target) => [target.address, target.name]));
  return report.targets.flatMap((target) => {
    const name = names.get(target.address) || shortAddress(target.address);
    if (target.outcome === "lowBalance") return [{ name, key: "rn.v.dry.problem" }];
    if (target.outcome !== "failed") return [];
    return [{ name, key: REASONS[target.reason ?? ""] ?? "rn.item.failed" }];
  });
}
