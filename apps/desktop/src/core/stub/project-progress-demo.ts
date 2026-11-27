import type { ProgressMatrix, ProjectVolume, VolumeRow } from "../projects-service";
import { demoTasks } from "./project-page-demo";

// The progress and the volume of the reference project, as prototype/data.js builds them (`matrixRows`, `byOpen`,
// `volumeRows`, `pjChoices`; `project-progress-demo.test.ts` runs the prototype and compares). Money in cents.

/** The prototype's generator (data.js `rng`, mulberry32). */
export function rng(start: number): () => number {
  let seed = start;
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The reference «now» without its zone: the screen shows the same date on any machine.
const NOW = "2026-11-13T21:42:00";
const EARLIER = "2026-11-12T22:05:00";

// 52 profiles, 7 of them unfinished; the missing marks follow the per-task counts of the checklist.
const INCOMPLETE: Record<number, string[]> = {
  14: ["t4", "t8"],
  18: ["t4", "t8", "t5"],
  22: ["t4", "t8", "t3", "t6"],
  31: ["t4", "t8", "t5", "t6"],
  40: ["t4", "t8", "t3", "t6"],
  47: ["t4", "t8", "t5", "t6"],
  51: ["t4", "t8", "t5", "t6"],
};

/** `long` is ours (J04): the reference draws no long profile names or notes on these tabs. */
export type DemoSize = "normal" | "many" | "long";

// The long state lengthens every other profile name, as the checklist lengthens every other task label.
const LONG_NAME =
  " · airdrop farm in the second group, Binance subaccount and its own residential proxy";

const farm = (num: number, size: DemoSize = "normal") =>
  `Farm ${String(num).padStart(3, "0")}${size === "long" && num % 2 === 1 ? LONG_NAME : ""}`;

function missing(count: number, i: number, taskIds: string[]): string[] {
  if (count <= 52) return INCOMPLETE[i + 1] ?? [];
  const r = rng(1300 + i);
  return r() < 0.3 ? taskIds.filter(() => r() < 0.35) : [];
}

/** Every profile against every task: unfinished profiles first, as the operator looks for those. */
export function demoMatrix(size: DemoSize): ProgressMatrix {
  const tasks = demoTasks("normal").map(({ id, label }) => ({ id, label }));
  const ids = tasks.map((task) => task.id);
  const count = size === "many" ? 200 : 52;
  const rows = Array.from({ length: count }, (_, i) => {
    const miss = missing(count, i, ids);
    return {
      profileId: `mp${i + 1}`,
      name: farm(i + 1, size),
      done: ids.filter((id) => !miss.includes(id)),
    };
  });
  const open = rows.filter((row) => row.done.length < ids.length);
  const finished = rows.filter((row) => row.done.length === ids.length);
  const wallets = rows.map((row) => ({
    id: `w-${row.profileId}`,
    profileId: row.profileId,
    chain: "evm" as const,
  }));
  return { tasks, rows: [...open, ...finished], wallets };
}

function volumeRow(i: number, size: DemoSize): VolumeRow {
  const r = rng(1700 + i);
  const transactions = 18 + Math.round(r() * 260);
  const volume = Math.round((40000 + r() * 2200000) * (i === 13 ? 1.8 : 1));
  const fees = Math.round(900 + r() * 14000);
  return {
    profileId: `mp${i + 1}`,
    name: farm(i + 1, size),
    transactions,
    volume: { raw: String(volume), decimals: 2 },
    fees: { raw: String(fees), decimals: 2 },
    last: i % 6 === 0 ? EARLIER : NOW,
  };
}

/** Every profile with its transactions, volume and fees, and the totals. */
export function demoVolume(size: DemoSize): ProjectVolume {
  const rows = Array.from({ length: size === "many" ? 200 : 52 }, (_, i) => volumeRow(i, size));
  const cents = (pick: (row: VolumeRow) => string | undefined) =>
    rows.reduce((total, row) => total + BigInt(pick(row) ?? "0"), 0n);
  return {
    rows,
    transactions: rows.reduce((total, row) => total + row.transactions, 0),
    volume: { raw: String(cents((row) => row.volume?.raw)), decimals: 2 },
    fees: { raw: String(cents((row) => row.fees?.raw)), decimals: 2 },
  };
}

/** The task «Mark done» opens on in the reference (prototype `PJ.tasks[3]`); its first choices are compared with
 * `pjChoices` by `mark-state.test.ts`. */
export const MARK_DEFAULTS = { task: "t4" };

/** The notes of the reference project (prototype `D.pjDetail.notes`). */
export const DEMO_NOTES =
  "Claim opens in two weeks. Keep the bridge volume under the weekly cap. Farm 014 and Farm 022 need the form re-submitted after the email change.";

/** A long note of the long state (ours, J04): paragraphs well past the height of the field. */
export const DEMO_NOTES_LONG = Array.from(
  { length: 24 },
  (_, i) =>
    `${i + 1}. ${DEMO_NOTES} Re-check the bridge receipts of the week and the proxy of every profile.`,
).join("\n");
