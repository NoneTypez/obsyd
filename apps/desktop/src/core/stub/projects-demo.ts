import type { ChainKey, ProjectRow, ProjectStatus } from "../projects-service";
import { seededRandom as rng } from "./fixtures";

// The demo projects of the reference, built the way prototype/data.js builds them (`PJ_LIST`, `PJ_LONG`, `PJ_MANY`,
// its seeded generator ported here; `projects-demo.test.ts` runs the prototype and compares). Fictional names. The
// reference shows UTC times; zone-less local times show the same on any machine.

const NETWORKS: ChainKey[] = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
const NOW = "2026-11-13T21:42:00";

/** The description of the reference project (prototype `D.pjDetail.desc`), for «Edit project». */
export const DEMO_DESCRIPTION =
  "Season 2 retroactive claim. Eligibility is checked from the profile wallets; the claim window closes on 2026-12-15.";

// The plugins of the reference project's checklist, each once (prototype `D.pjDetail.tasks`); the other demo
// projects have no checklist in the reference.
const NEBULA_PLUGINS = 7;

type Fixed = [string, string, ChainKey[], ProjectStatus, number, number, number, string];

function row(fixed: Fixed): ProjectRow {
  const [id, name, chains, status, done, total, tasks, updatedAt] = fixed;
  // Only the first project has its detail in the reference (prototype `D.pjDetail`).
  const description = id === "nebula" ? DEMO_DESCRIPTION : "";
  const plugins = id === "nebula" ? NEBULA_PLUGINS : 0;
  return {
    id,
    name,
    description,
    chains,
    status,
    tasks,
    plugins,
    profiles: { done, total },
    updatedAt,
  };
}

const NORMAL: Fixed[] = [
  ["nebula", "Nebula L2", ["evm"], "claim", 45, 52, 8, NOW],
  ["helix", "Helix Lend", ["evm"], "active", 14, 52, 6, "2026-11-13T20:20:00"],
  ["orbit", "Orbit Bridge", ["evm", "solana"], "active", 27, 48, 7, "2026-11-13T18:40:00"],
  ["kite", "Kite DEX", ["evm"], "active", 23, 40, 5, "2026-11-12T22:05:00"],
  ["prism", "Prism Perps", ["evm", "solana"], "new", 21, 52, 5, "2026-11-12T09:30:00"],
  ["aster", "Aster Vault", ["sui", "ton"], "new", 5, 30, 4, "2026-11-10T08:02:00"],
  ["lumen", "Lumen Staking", ["cosmos"], "ended", 38, 38, 3, "2026-10-28T11:00:00"],
];

const LONG: Fixed[] = [
  [
    "nebula",
    "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign",
    ["evm", "solana", "sui", "ton", "cosmos", "bitcoin"],
    "claim",
    45,
    52,
    8,
    NOW,
  ],
  [
    "helix",
    "Helix Lending Protocol Genesis Liquidity Programme",
    ["evm"],
    "active",
    14,
    52,
    6,
    "2026-11-13T20:20:00",
  ],
  [
    "orbit",
    "Orbit Cross-Chain Bridge Points Season",
    ["evm", "solana"],
    "active",
    27,
    48,
    7,
    "2026-11-13T18:40:00",
  ],
];

const NAMES = [
  "Nebula",
  "Helix",
  "Orbit",
  "Kite",
  "Prism",
  "Aster",
  "Vela",
  "Quartz",
  "Lumen",
  "Sable",
  "Tarn",
];
const KINDS = ["L2", "Lend", "Bridge", "DEX", "Perps", "Vault"];
const STATUSES: ProjectStatus[] = ["active", "new", "claim", "ended"];

/** Forty projects of the `many` state, as `PJ_MANY` draws them. */
function many(): ProjectRow[] {
  return Array.from({ length: 40 }, (_, i) => {
    const r = rng(700 + i);
    const total = 24 + Math.floor(r() * 29);
    const picked = NETWORKS.filter((_, k) => (i + k) % 3 === 0).slice(0, 3);
    const chains = [...new Set(i % 3 ? picked : [...picked, "evm" as const])];
    const done = Math.floor(r() * (total + 1));
    const tasks = 3 + Math.floor(r() * 6);
    const name = `${NAMES[i % 11]} ${KINDS[i % 6]} ${i + 1}`;
    const status = STATUSES[i % 4] ?? "active";
    const updatedAt = i % 5 === 0 ? "2026-11-13T20:58:00" : NOW;
    return {
      id: `pm${i}`,
      name,
      description: "",
      chains,
      status,
      tasks,
      plugins: 0,
      profiles: { done, total },
      updatedAt,
    };
  });
}

/** The projects of a reference list: `normal`, `long` or `many`. */
export function demoProjects(kind: "normal" | "long" | "many"): ProjectRow[] {
  if (kind === "many") return many();
  return (kind === "long" ? LONG : NORMAL).map(row);
}
