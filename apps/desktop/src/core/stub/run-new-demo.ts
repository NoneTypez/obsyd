// The new-run wizard of the reference (prototype data.js `runNew`): five projects, the plugins the screens already
// name, three groups, 50 of 52 profiles with two skipped, the preview's first eight wallets and its trial (RN03b:
// the totals, the rows' estimates, Farm 040 below the gas estimate). `run-new-demo.test.ts`
// runs the prototype and compares. Fictional names and addresses.

import type { DryRunReport, DryTarget, RunOptions, RunPlan } from "../runs-service";
import { demoPlugins } from "./plugins-demo";

/** prototype `runNew.projects`: id, name, status, profiles, the plugins of its tasks. */
const PROJECTS: [string, string, "claim" | "active" | "new", number, string[]][] = [
  ["nebula", "Nebula L2", "claim", 52, ["claim", "check", "mint", "form"]],
  ["helix", "Helix Lend", "active", 52, ["daily", "check"]],
  ["orbit", "Orbit Bridge", "active", 48, ["bridge", "swap"]],
  ["kite", "Kite DEX", "active", 40, ["swap", "liquidity"]],
  ["prism", "Prism Perps", "new", 52, ["vote", "swap"]],
];

/** prototype `runNew.scopes` after «all». */
const GROUPS: [string, string][] = [
  ["main", "Main farm"],
  ["second", "Second batch"],
  ["hunt", "Late airdrops"],
];

export const DEMO_RUN_OPTIONS: RunOptions = {
  projects: PROJECTS.map(([id, name, status, profiles, plugins]) => ({
    id,
    name,
    status,
    profiles,
    plugins,
  })),
  plugins: demoPlugins("normal").map((p) => ({
    id: p.id,
    name: p.name,
    version: p.version,
    enabled: p.enabled,
  })),
  groups: GROUPS.map(([id, name]) => ({ id, name })),
};

/** The preview's wallets as the reference shortens them (`0x7a3e…f21c`): the whole fictional address. */
const SHOWN = [
  "0x7a3e…f21c",
  "0x91bd…3a04",
  "0x2c77…e9d0",
  "0xb40f…117a",
  "0x5e29…c8b3",
  "0xd813…0f66",
  "0x38a1…b2e5",
  "0xf64c…09d2",
];

function addressOf(index: number): string {
  const shown = SHOWN[index];
  if (shown) {
    const [head = "", tail = ""] = shown.split("…");
    return `${head}${"0".repeat(42 - head.length - tail.length)}${tail}`;
  }
  return `0x${(index + 1).toString(16).padStart(4, "0").repeat(10)}`;
}

const SKIPPED = new Map([
  ["Farm 051", "noWallet"],
  ["Farm 022", "proxyFail"],
] as const);

const farm = (n: number) => `Farm ${String(n).padStart(3, "0")}`;

/** 52 profiles: Farm 051 has no wallet of the network, Farm 022's proxy failed; the other 50 are the targets. */
export const DEMO_RUN_PLAN: RunPlan = {
  targets: Array.from({ length: 52 }, (_, i) => farm(i + 1))
    .filter((name) => !SKIPPED.has(name as never))
    .map((name, index) => ({ name, address: addressOf(index) })),
  skipped: [...SKIPPED].map(([name, reason]) => ({ name, reason })),
  steps: ["check", "claim"],
};

/** prototype `runNew.preview` and `runNew.dry`: the totals, the first rows' estimates and Farm 040 below the gas. */
const PREVIEW = { estCents: 64000, gasCents: 18500 };
const ROW_CENTS = [1400, 1250, 1600, 1100, 1350, 1500, 1200, 1450];
const BELOW_GAS = "Farm 040";

const cents = (value: number) => ({ raw: String(value), decimals: 2 });

/** The trial of the reference after `done` targets: the next one in flight, the rest waiting. */
export function demoDryReport(plan: RunPlan, done: number): DryRunReport {
  const total = plan.targets.length;
  const targets = plan.targets.map((target, index): DryTarget => {
    const spent = ROW_CENTS[index % ROW_CENTS.length] ?? 0;
    if (index >= done) {
      const outcome = index === done ? "checking" : "waiting";
      return { address: target.address, spend: null, gas: null, outcome, reason: null };
    }
    return {
      address: target.address,
      spend: cents(spent),
      gas: cents(Math.round((spent * PREVIEW.gasCents) / PREVIEW.estCents)),
      outcome: target.name === BELOW_GAS ? "lowBalance" : "passed",
      reason: null,
    };
  });
  return {
    done,
    total,
    going: done < total,
    finished: done === total,
    spend: cents(PREVIEW.estCents),
    gas: cents(PREVIEW.gasCents),
    targets,
  };
}
