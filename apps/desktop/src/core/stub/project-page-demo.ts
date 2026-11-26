import type { PluginChoice, TaskRow } from "../projects-service";

// The checklist of the reference project, as prototype/data.js holds it (`PJ_TASKS`, `PJ_TASKS_LONG`,
// `PJ_PLUGINS`; `project-page-demo.test.ts` runs the prototype and compares). A plugin's id is its name here.

/** The project whose card the reference draws (prototype `D.pjDetail.id`). */
export const DEMO_PROJECT_ID = "nebula";

/** The task the reference menu, edit and deletion act on (prototype `target=t3`, `PJ.tasks[2]`). */
export const DEMO_TASK_ID = "t3";

// The plugins of the prototype with their versions, in its order.
const PLUGINS: [string, string][] = [
  ["bridge", "0.9.3"],
  ["swap", "0.9.3"],
  ["liquidity", "0.8.0"],
  ["mint", "0.2.1"],
  ["form", "0.4.0"],
  ["check", "1.1.0"],
  ["claim", "1.2.0"],
  ["daily", "1.0.1"],
  ["vote", "0.3.0"],
];

// id, label, plugin ("" by hand), profiles that marked it.
const TASKS: [string, string, string, number][] = [
  ["t1", "Bridge ETH to Nebula", "bridge", 52],
  ["t2", "Swap on Nebula DEX", "swap", 52],
  ["t3", "Add liquidity to the ETH/USDC pool", "liquidity", 50],
  ["t4", "Mint the season pass", "mint", 45],
  ["t5", "Join the Discord and link the wallet", "", 48],
  ["t6", "Fill in the eligibility form", "form", 47],
  ["t7", "Check eligibility", "check", 52],
  ["t8", "Claim tokens", "claim", 45],
];

// The long state lengthens every other label (prototype `PJ_TASKS_LONG`).
const LONG_TAIL =
  " · do it once per profile, from the profile wallet and through the profile proxy, then wait for the confirmation email";

/** Every plugin a task can be attached to. */
export function demoPlugins(): PluginChoice[] {
  return PLUGINS.map(([name, version]) => ({ id: name, name, version }));
}

/** The checklist of the reference project: `normal` or `long` labels. */
export function demoTasks(kind: "normal" | "long"): TaskRow[] {
  const plugins = demoPlugins();
  return TASKS.map(([id, label, plugin, done], i) => ({
    id,
    label: kind === "long" && i % 2 === 0 ? label + LONG_TAIL : label,
    plugin: plugins.find((p) => p.id === plugin) ?? null,
    done,
  }));
}
