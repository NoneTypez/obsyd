import type {
  CheckedPackage,
  PackageProblem,
  PluginCheck,
  PluginFolderInfo,
} from "../../../core/plugins-service";
import type { StepData } from "../../../ui/Steps";

/**
 * The install wizard (PL-03, PL04): choose a folder → check it (the expected hash compared whole) → confirm the
 * trust and install. A refusal shows its problems or the two hashes; «Choose another folder» starts again.
 */
export type InstallStep =
  | { kind: "pick"; failed?: boolean }
  | { kind: "picked"; folder: PluginFolderInfo; expected: string; failed?: boolean }
  | { kind: "checking"; folder: PluginFolderInfo; expected: string }
  | {
      kind: "confirm";
      folder: PluginFolderInfo;
      package: CheckedPackage;
      trusted: boolean;
      busy: boolean;
      failed?: boolean;
    }
  | { kind: "error"; folder: PluginFolderInfo; problems: PackageProblem[]; changed: boolean }
  | { kind: "mismatch"; folder: PluginFolderInfo; entered: string; computed: string };

/** The expected hash as the core takes it: empty is none; 1 to 64 hexadecimal digits; anything else is invalid. */
export function expectedOf(text: string): { ok: true; value: string | null } | { ok: false } {
  const value = text.trim();
  if (value === "") return { ok: true, value: null };
  return /^[0-9a-fA-F]{1,64}$/.test(value) ? { ok: true, value } : { ok: false };
}

/** The step the answer of the check leads to. */
export function afterCheck(
  folder: PluginFolderInfo,
  entered: string,
  check: PluginCheck,
): InstallStep {
  if ("Passed" in check && check.Passed) {
    return { kind: "confirm", folder, package: check.Passed, trusted: false, busy: false };
  }
  if ("Refused" in check && check.Refused) {
    const { problems, files } = check.Refused;
    return { kind: "error", folder: { ...folder, files }, problems, changed: false };
  }
  const computed = "Mismatch" in check && check.Mismatch ? check.Mismatch.computed : "";
  return { kind: "mismatch", folder, entered: entered.trim(), computed };
}

const ORDER: Record<InstallStep["kind"], number> = {
  pick: 0,
  picked: 0,
  checking: 1,
  error: 1,
  mismatch: 1,
  confirm: 2,
};

/** The three marks of the wizard (labels filled by the dialog): done before the current one, todo after it. */
export function stepsOf(step: InstallStep): Pick<StepData, "state">[] {
  const current = ORDER[step.kind];
  return [0, 1, 2].map((index) => ({
    state: index < current ? "done" : index === current ? "current" : "todo",
  }));
}
