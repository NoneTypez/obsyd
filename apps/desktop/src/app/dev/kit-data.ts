// Demo values of the reference `kit` board (prototype data.js), for the dev pages only. Invented, not real data.

export interface KitRun {
  project: string;
  plugin: string;
  done: number;
  total: number;
  spentCents: bigint;
  limitCents: bigint;
  minutesLeft: number;
}

export const KIT_RUNS: readonly KitRun[] = [
  {
    project: "Nebula L2",
    plugin: "claim",
    done: 62,
    total: 100,
    spentCents: 41_200n,
    limitCents: 80_000n,
    minutesLeft: 84,
  },
  {
    project: "Helix Lend",
    plugin: "daily",
    done: 38,
    total: 50,
    spentCents: 9_600n,
    limitCents: 30_000n,
    minutesLeft: 310,
  },
];

/** When the data sources last answered, in the offline state. */
export const KIT_LAST_OK_OFFLINE = "2026-11-13T20:58:00Z";
/** The time of the «Updated at» tooltip. */
export const KIT_TOOLTIP_TIME = "2026-11-13T21:42:00Z";
export const KIT_WALLET = { name: "Farm 014 · EVM", address: "0x7a3e…f21c" };

/** The share of the limit spent, in percent (for the meter). */
export function spentPercent(run: KitRun): number {
  // Whole percent, half up (the prototype's Math.round): 412 of 800 is 52 %, not 51.
  return Number((run.spentCents * 200n + run.limitCents) / (run.limitCents * 2n));
}
