// The demo plugins of the reference (prototype data.js «plugins (module 7)»): proper names and fictional hashes made
// by the prototype's own generator, so the stub shows exactly the reference rows. Times are zone-less.
import type { CheckedPackage, PluginFolderInfo, PluginRow } from "../plugins-service";
import { seededRandom } from "./fixtures";

const HEX = "0123456789abcdef";

/** The prototype's `hex64`: 64 hexadecimal digits from a seed. */
export function hex64(seed: number): string {
  const next = seededRandom(seed);
  let out = "";
  for (let i = 0; i < 64; i++) out += HEX.charAt(Math.floor(next() * 16));
  return out;
}

type Def = [
  id: string,
  description: string,
  requests: PluginRow["requests"],
  on: boolean,
  at: string,
  used: number,
];

/** prototype `PL_DEF`, with the number of projects its derived «Used in» gives each plugin. */
const DEFS: Def[] = [
  [
    "bridge",
    "Moves ETH between L1 and an L2 through the project's official bridge",
    ["network", "signing"],
    true,
    "2026-09-14T10:12:00",
    2,
  ],
  [
    "swap",
    "Swaps one token for another on a DEX with a slippage cap",
    ["network", "signing"],
    true,
    "2026-09-14T10:12:00",
    4,
  ],
  [
    "liquidity",
    "Adds liquidity to a pool and removes it on a schedule",
    ["network", "signing"],
    true,
    "2026-09-30T18:40:00",
    2,
  ],
  [
    "mint",
    "Mints a season pass from the project contract",
    ["network", "signing"],
    true,
    "2026-10-21T09:05:00",
    1,
  ],
  [
    "form",
    "Fills in a web form in the profile's own browser",
    ["network", "browser"],
    true,
    "2026-10-02T13:30:00",
    2,
  ],
  [
    "check",
    "Checks airdrop eligibility without signing anything",
    ["network"],
    true,
    "2026-09-05T08:00:00",
    2,
  ],
  [
    "claim",
    "Checks eligibility, then claims the airdrop to the wallet",
    ["network", "signing"],
    true,
    "2026-09-05T08:00:00",
    2,
  ],
  [
    "daily",
    "Daily check-in on a lending protocol",
    ["network", "signing"],
    true,
    "2026-10-08T07:15:00",
    1,
  ],
  [
    "vote",
    "Votes on governance proposals in the browser",
    ["network", "browser"],
    true,
    "2026-11-01T19:20:00",
    1,
  ],
  [
    "probe",
    "Reads a contract and logs the result; used to test a new RPC",
    ["network"],
    false,
    "2026-11-10T16:45:00",
    0,
  ],
];

/** prototype `PJ_PLUGINS`: the versions projects and runs already name. */
const VERSIONS: Record<string, string> = {
  bridge: "0.9.3",
  swap: "0.9.3",
  liquidity: "0.8.0",
  mint: "0.2.1",
  form: "0.4.0",
  check: "1.1.0",
  claim: "1.2.0",
  daily: "1.0.1",
  vote: "0.3.0",
};

const LONG_NAMES = [
  "nebula-season-2-retroactive-claim-with-eligibility-prechecks",
  "cross-chain-bridge-points-season-daily-volume-top-up",
  "genesis-liquidity-programme-pool-rebalancer",
];
const LONG_TAIL =
  " across every wave of the season, with retries and a per-profile delay that follows the project rules";

function row(
  [id, description, requests, enabled, at, used]: Def,
  index: number,
  long: boolean,
): PluginRow {
  const version = VERSIONS[id] ?? "0.1.0";
  const stretched = long && index < 3;
  const name = stretched ? (LONG_NAMES[index] ?? id) : id;
  // The manifest's id is the name the prototype shows (its card writes the name in the `id` row).
  return {
    id,
    key: name,
    name,
    description: stretched ? description + LONG_TAIL : description,
    version: stretched && index === 0 ? `${version}-rc.12+build.20261113` : version,
    hash: hex64(3100 + index),
    kind: "task",
    requests,
    enabled,
    usedIn: used,
    installedAt: at,
    testedAt: null,
  };
}

/** The plugins of the reference list: `normal`, or `long` with three long names and descriptions. */
export function demoPlugins(kind: "normal" | "long"): PluginRow[] {
  return DEFS.map((def, index) => row(def, index, kind === "long"));
}

/** prototype `pluginAdapters`: the one adapter of the exchange adapters tab. */
export const DEMO_ADAPTERS: PluginRow[] = [
  {
    id: "acme-ex",
    key: "acme-ex",
    name: "acme-ex",
    description: "Spot balances and deposit addresses for Acme Exchange",
    version: "0.1.0",
    hash: hex64(3200),
    kind: "adapter",
    requests: ["network", "exchange"],
    enabled: true,
    usedIn: 0,
    installedAt: "2026-11-12T16:18:00",
    testedAt: "2026-11-12T16:20:00",
  },
];

interface DemoPackage {
  folder: PluginFolderInfo;
  package: CheckedPackage;
}

function demoPackage(
  name: string,
  version: string,
  description: string,
  requests: PluginRow["requests"],
  seed: number,
  files: number,
): DemoPackage {
  const kind = requests.includes("exchange") ? "adapter" : "task";
  const pkg = { key: name, name, version, description, kind, requests, hash: hex64(seed), files };
  return { folder: { name, files }, package: { ...pkg, expected: true } as CheckedPackage };
}

/** prototype `pluginInstall`: what the check reads from the chosen folder, and the two refusals. */
export const DEMO_INSTALL = {
  plugin: demoPackage(
    "recap",
    "0.2.0",
    "Collects the day's run results into one summary line per project",
    ["network"],
    3300,
    6,
  ),
  adapter: demoPackage(
    "zenith-ex",
    "0.3.0",
    "Spot balances and deposit addresses for Zenith Exchange",
    ["network", "exchange"],
    3400,
    9,
  ),
  badFields: ["version", "entry"],
  expected: "9c41e0a7d2b8",
  mismatch: hex64(3500).slice(0, 12),
};
