import type { StateEntry } from "./select.ts";

export interface SweepArgs {
  /** Only states of these screens (none: every screen). */
  screens: string[];
  /** Only these states by name (none: every state). */
  names: string[];
  jobs: number;
  fit: boolean;
  /** Audit contrast, names, targets and focus at 1200×800 (Z02). */
  a11y: boolean;
  /** Write side-by-side pictures for the states that are not a match or agreed. */
  compare: boolean;
}

const DEFAULT_JOBS = 4;

function listOf(value: string | undefined, flag: string): string[] {
  if (!value) throw new Error(`${flag} needs a value`);
  return value.split(",").filter(Boolean);
}

export function parseSweepArgs(argv: string[]): SweepArgs {
  const args: SweepArgs = {
    screens: [],
    names: [],
    jobs: DEFAULT_JOBS,
    fit: true,
    a11y: true,
    compare: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--screen") args.screens.push(...listOf(argv[++i], flag));
    else if (flag === "--name") args.names.push(...listOf(argv[++i], flag));
    else if (flag === "--jobs") {
      const jobs = Number(argv[++i]);
      if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16)
        throw new Error("--jobs must be 1 to 16");
      args.jobs = jobs;
    } else if (flag === "--no-fit") args.fit = false;
    else if (flag === "--no-a11y") args.a11y = false;
    else if (flag === "--no-compare") args.compare = false;
    else throw new Error(`unknown argument "${flag}"`);
  }
  return args;
}

/** The states a sweep covers, in the order of the reference list; an unknown screen or name is an error. */
export function pickStates(states: StateEntry[], args: SweepArgs): StateEntry[] {
  const screens = new Set(states.map((s) => s.screen));
  const names = new Set(states.map((s) => s.name));
  for (const screen of args.screens)
    if (!screens.has(screen)) throw new Error(`no screen "${screen}" in states.json`);
  for (const name of args.names)
    if (!names.has(name)) throw new Error(`no state "${name}" in states.json`);
  return states.filter(
    (s) =>
      (args.screens.length === 0 || args.screens.includes(s.screen)) &&
      (args.names.length === 0 || args.names.includes(s.name)),
  );
}
