import type { MarkTarget, ProgressMatrix } from "../../../../core/projects-service";
import { chainOf } from "../../../../ui/brand/chains";

export type MarkKind = "profile" | "wallet";

export interface MarkChoice {
  value: string;
  label: string;
}

/**
 * What «Mark done manually» offers for a task (PJ-05, J03): the profiles that have not done it, or their wallets in
 * the project's networks («Farm 014 · EVM»), in the order of the matrix (unfinished first, by name).
 */
export function markChoices(matrix: ProgressMatrix, taskId: string, kind: MarkKind): MarkChoice[] {
  const open = matrix.rows.filter((row) => !row.done.includes(taskId));
  if (kind === "profile") return open.map((row) => ({ value: row.profileId, label: row.name }));
  return open.flatMap((row) =>
    matrix.wallets
      .filter((wallet) => wallet.profileId === row.profileId)
      .map((wallet) => ({
        value: wallet.id,
        label: `${row.name} · ${chainOf(wallet.chain).label}`,
      })),
  );
}

/** The task the dialog opens on from the progress tab: the first one somebody has not done, else the first. */
export function firstOpenTask(matrix: ProgressMatrix): string | undefined {
  const open = matrix.tasks.find((task) => matrix.rows.some((row) => !row.done.includes(task.id)));
  return (open ?? matrix.tasks[0])?.id;
}

export function markTarget(kind: MarkKind, id: string): MarkTarget {
  return kind === "profile" ? { profile: { id } } : { wallet: { id } };
}
