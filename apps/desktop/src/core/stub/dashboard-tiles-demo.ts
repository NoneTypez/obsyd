import type { DashboardStats, ProjectRow, ProjectStatus, TodoRow } from "../bindings";
import type { LogLine } from "../log-service";
import type { FuturesPosition } from "../positions-service";
import { demoLog, demoLogSeq } from "./log-demo";
import { rng } from "./project-progress-demo";

// The tiles of the reference dashboard, as prototype/data.js builds them (`todo`, `todoLong`, `projects`,
// `projectsLong`, `projectsMany`, `positions`, `log`, `stats`; `dashboard-tiles-demo.test.ts` runs the prototype
// and compares). Money is cents; prices are the prototype's numbers as decimal text.

type Todo = [string, string, number, number];

const TODO: Todo[] = [
  ["Daily check-in", "Helix Lend", 38, 52],
  ["Bridge 0.01 ETH", "Orbit Bridge", 21, 48],
  ["Swap and add liquidity", "Kite DEX", 17, 40],
  ["Mint the season pass", "Nebula L2", 9, 52],
  ["Vote in the governance poll", "Prism Perps", 31, 52],
];

const TODO_LONG: Todo[] = [
  [
    "Complete the community quest, watch the video and fill in the feedback form",
    "Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign",
    38,
    52,
  ],
  [
    "Bridge funds and swap on three different decentralised exchanges",
    "Orbit Cross-Chain Bridge",
    21,
    48,
  ],
];

/** The id `projects-demo.ts` gives the project: its first word, so «Open» finds the stub's project card. */
const projectIdOf = (name: string) => name.split(" ")[0]?.toLowerCase() ?? name;

/** The To Do tasks of the reference: `long` has two with long names. */
export function demoTodo(kind: "normal" | "long"): TodoRow[] {
  return (kind === "long" ? TODO_LONG : TODO).map(([task, project, left, total], i) => ({
    taskId: `todo-${i + 1}`,
    task,
    projectId: projectIdOf(project),
    project,
    left,
    total,
  }));
}

export function demoStats(): DashboardStats {
  return { profiles: 52, networks: 6, exchangeAccounts: 6, runsDone: 31, runsWithErrors: 4 };
}

type Project = [string, number, number, ProjectStatus];

const PROJECTS: Project[] = [
  ["Nebula L2", 45, 52, "claim"],
  ["Helix Lend", 14, 52, "active"],
  ["Orbit Bridge", 27, 48, "active"],
  ["Kite DEX", 23, 40, "active"],
  ["Prism Perps", 21, 52, "new"],
  ["Aster Vault", 5, 30, "new"],
];

const PROJECTS_LONG: Project[] = [
  ["Nebula Layer-2 Mainnet Season 2 Retroactive Claim Campaign", 45, 52, "claim"],
  ["Helix Lending Protocol Genesis Liquidity Programme", 14, 52, "active"],
  ["Orbit Cross-Chain Bridge Points Season", 27, 48, "active"],
];

const MANY_FIRST = [
  "Nebula",
  "Helix",
  "Orbit",
  "Kite",
  "Prism",
  "Aster",
  "Vela",
  "Quartz",
  "Lumen",
];
const MANY_FIRST_REST = ["Sable", "Tarn"];
const MANY_SECOND = ["L2", "Lend", "Bridge", "DEX", "Perps", "Vault"];
const MANY_STATUS: ProjectStatus[] = ["active", "new", "claim"];

/** prototype `projectsMany`: 22 generated projects. */
function many(): Project[] {
  const first = [...MANY_FIRST, ...MANY_FIRST_REST];
  return Array.from({ length: 22 }, (_, i): Project => {
    const r = rng(100 + i);
    const total = 30 + Math.floor(r() * 23);
    const name = `${first[i % 11]} ${MANY_SECOND[i % 6]} ${i + 1}`;
    return [name, Math.floor(r() * total), total, MANY_STATUS[i % 3] ?? "active"];
  });
}

/** The projects of the progress tile, as the projects list answers them. */
export function demoDashProjects(kind: "normal" | "long" | "many"): ProjectRow[] {
  const list = kind === "many" ? many() : kind === "long" ? PROJECTS_LONG : PROJECTS;
  // `many` repeats first words, so its ids stay numbered (it has no To Do tasks).
  return list.map(([name, done, total, status], i) => ({
    id: kind === "many" ? `dash-p${i + 1}` : projectIdOf(name),
    name,
    description: "",
    chains: [],
    status,
    tasks: 4,
    plugins: 1,
    profiles: { done, total },
    updatedAt: "2026-11-13T21:00:00",
  }));
}

const usd = (cents: number) => ({ raw: String(cents), decimals: 2 });

const NAMES: Record<string, string> = { okx: "OKX", bybit: "Bybit", binance: "Binance" };

export function demoPositions(): FuturesPosition[] {
  const rows: [
    string,
    "long" | "short",
    number,
    string,
    number,
    string,
    string,
    string,
    number,
    number,
  ][] = [
    ["SUI-PERP", "long", 10, "okx", 90000, "3.84", "3.71", "3.49", -3000, 590],
    ["ETH-PERP", "long", 5, "bybit", 420000, "3412", "3538", "2781", 15500, 2140],
    ["SOL-PERP", "short", 3, "binance", 210000, "182.4", "179.1", "238.6", 3800, 3320],
  ];
  return rows.map(([pair, side, leverage, exchange, size, entry, mark, liq, pnl, dist], i) => ({
    id: `pos-${i + 1}`,
    pair,
    side,
    leverage,
    exchange,
    exchangeName: NAMES[exchange] ?? exchange,
    size: usd(size),
    entry,
    mark,
    liquidation: liq,
    pnl: usd(pnl),
    distanceBp: dist,
    atRisk: i === 0,
  }));
}

// prototype `D.log` after it resolves its references, newest first; the audit line is the journal's other tab.
const LOG_NORMAL = ["t0", "t1", "t2", "r2-3", "t3"];
const LOG_ALL = ["t0", "t1", "t2", "r2-3", "t3", "h1-5", "t4"];

/** The recent events of the tile; `many` repeats the reference's list four times, as the prototype does. */
export function demoDashLog(kind: "normal" | "many"): LogLine[] {
  const journal = demoLog("normal");
  const pick = (id: string) => {
    const seq = demoLogSeq("normal", id);
    const found = journal.find((line) => line.seq === seq);
    if (!found) throw new Error(`no line ${id} in the demo journal`);
    return found;
  };
  const ids = kind === "many" ? [...LOG_ALL, ...LOG_ALL, ...LOG_ALL, ...LOG_ALL] : LOG_NORMAL;
  // Newest first, each with a place of its own (the newest has the highest).
  return ids.map((id, i) => ({ ...pick(id), seq: ids.length - i }));
}
