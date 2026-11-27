// The card of each demo plugin (prototype data.js «plugins (module 7)»: `plUsage` and `runList`): the projects that
// use it and its newest runs, as the prototype derives them. Times are zone-less.
import type { PluginPage, PluginProject, PluginRun } from "../plugins-service";

type Use = [id: string, name: string, status: PluginProject["status"], tasks: string[]];
type Run = [
  id: string,
  project: string,
  status: PluginRun["status"],
  done: number,
  total: number,
  at: string,
];

const NEBULA = (task: string): Use => ["nebula", "Nebula L2", "claim", [task]];

/** prototype `plUsage`: Nebula L2 by its task, the others by the run wizard and the run history. */
const USED: Record<string, Use[]> = {
  bridge: [NEBULA("Bridge ETH to Nebula"), ["orbit", "Orbit Bridge", "active", []]],
  swap: [
    NEBULA("Swap on Nebula DEX"),
    ["orbit", "Orbit Bridge", "active", []],
    ["kite", "Kite DEX", "active", []],
    ["prism", "Prism Perps", "new", []],
  ],
  liquidity: [NEBULA("Add liquidity to the ETH/USDC pool"), ["kite", "Kite DEX", "active", []]],
  mint: [NEBULA("Mint the season pass")],
  form: [NEBULA("Fill in the eligibility form"), ["aster", "Aster Vault", "new", []]],
  check: [NEBULA("Check eligibility"), ["helix", "Helix Lend", "active", []]],
  claim: [NEBULA("Claim tokens"), ["lumen", "Lumen Staking", "ended", []]],
  daily: [["helix", "Helix Lend", "active", []]],
  vote: [["prism", "Prism Perps", "new", []]],
};

/** prototype `runList.active` and `runList.normal` by plugin, newest first. */
const RUNS: Record<string, Run[]> = {
  bridge: [
    ["h1", "Orbit Bridge", "limit", 33, 40, "2026-11-13T14:10:00"],
    ["h7", "Orbit Bridge", "stopped", 18, 48, "2026-11-11T10:20:00"],
  ],
  swap: [["h2", "Kite DEX", "done", 80, 80, "2026-11-13T09:05:00"]],
  form: [["h6", "Aster Vault", "failed", 9, 30, "2026-11-11T21:15:00"]],
  check: [["h4", "Nebula L2", "done", 52, 52, "2026-11-12T18:00:00"]],
  claim: [
    ["r1", "Nebula L2", "running", 62, 100, "2026-11-13T17:06:00"],
    ["h9", "Lumen Staking", "done", 38, 38, "2026-11-09T12:40:00"],
  ],
  daily: [
    ["r2", "Helix Lend", "running", 38, 50, "2026-11-13T19:50:00"],
    ["h5", "Helix Lend", "done", 50, 50, "2026-11-12T08:00:00"],
    ["h8", "Helix Lend", "done", 50, 50, "2026-11-11T08:00:00"],
  ],
  vote: [["h3", "Prism Perps", "doneErrors", 46, 52, "2026-11-12T20:30:00"]],
};

/** The card of a demo plugin by its id (an unknown one is a plugin nothing uses). */
export function demoPluginPage(id: string): PluginPage {
  return {
    entry: "src/index.ts",
    used: (USED[id] ?? []).map(([projectId, name, status, tasks]) => ({
      projectId,
      name,
      status,
      tasks: [...tasks],
    })),
    runs: (RUNS[id] ?? []).map(([runId, project, status, done, total, startedAt]) => ({
      runId,
      project,
      startedAt,
      status,
      actions: { done, total },
    })),
  };
}
