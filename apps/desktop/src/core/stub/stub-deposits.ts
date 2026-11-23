import type {
  AddressRefusal,
  CsvReport,
  DepositAddressList,
  DepositRow,
  DepositsService,
  PullReport,
} from "../deposits-service";
import type { ScreenSelection } from "./dev-params";
import { DEMO_CSV, DEMO_PULL, demoAddresses } from "./exchange-addresses-demo";

/** The reference report; the all-rejected state adds lines 2 and 3 after it (prototype `csv("allrejected")`). */
const REPORT: CsvReport = { accepted: DEMO_CSV.accepted, refused: [...DEMO_CSV.refused] };
const ALL_REJECTED: CsvReport = {
  accepted: 0,
  refused: [...DEMO_CSV.refused, { line: 2, reason: "format" }, { line: 3, reason: "format" }],
};
// The reference pull: 22 found, 9 wallets still without an address; the loading state stands at 31 of 64.
const PULLED: PullReport = {
  checked: DEMO_PULL.total,
  total: DEMO_PULL.total,
  found: DEMO_PULL.found,
  stillMissing: 9,
  failed: 0,
};
// The reference exchanges whose API gives no deposit address (prototype data.js `api: "no"`).
const NO_API = new Set(["kucoin", "mexc", "bingx", "htx"]);

type Listener = (done: number, total: number) => void;

function startList(state: string | undefined): DepositAddressList {
  if (state === "many") return demoAddresses("many");
  if (state === "long") return demoAddresses("long");
  const list = demoAddresses("normal");
  return state === "empty" ? { ...list, rows: [] } : list;
}

/** Stores an address in memory: one address belongs to one wallet, as in the core. */
function store(rows: DepositRow[], next: DepositRow): AddressRefusal | null {
  const owner = rows.find((r) => r.address === next.address && r.walletId !== next.walletId);
  if (owner) return { reason: "Taken", wallet: owner.wallet };
  const at = rows.findIndex(
    (r) =>
      r.walletId === next.walletId && r.accountId === next.accountId && r.network === next.network,
  );
  if (at >= 0) rows[at] = { ...next, id: rows[at]?.id ?? next.id };
  else rows.push(next);
  return null;
}

/**
 * The stand-in deposit addresses: the reference rows on every exchange of the reference, the state of the
 * addresses tab (`tab=addresses`), the reference CSV file and report, a pull that stands at 31 of 64 in its loading
 * state and is refused on an exchange without the API (KuCoin of the reference). Changes live in memory.
 */
export function createStubDeposits(dev: ScreenSelection): DepositsService {
  const state = dev.extra.tab === "addresses" ? dev.state : "normal";
  const overlay = dev.overlay;
  const lists = new Map<string, DepositAddressList>();
  const of = (exchange: string) => {
    const known = lists.get(exchange) ?? startList(state);
    lists.set(exchange, known);
    return known;
  };
  const importers = new Set<Listener>();
  const pullers = new Set<Listener>();
  const tell = (set: Set<Listener>, done: number, total: number) => {
    for (const listener of set) listener(done, total);
  };
  const listen = (set: Set<Listener>) => (listener: Listener) => {
    set.add(listener);
    return () => set.delete(listener);
  };
  return {
    list: (exchange) => {
      if (state === "loading") return new Promise(() => undefined);
      if (state === "error") return Promise.reject("Refused");
      const list = of(exchange);
      return Promise.resolve({ ...list, rows: [...list.rows] });
    },
    set: (exchange, request) => {
      const list = of(exchange);
      const wallet = list.wallets.find((w) => w.id === request.walletId);
      const account = list.accounts.find((a) => a.id === request.accountId);
      const network = list.networks.find((n) => n.key === request.network);
      if (!wallet || !account || !network)
        return Promise.reject({ reason: "Refused", wallet: null });
      const row: DepositRow = {
        ...{
          id: `s${list.rows.length}`,
          walletId: wallet.id,
          wallet: wallet.label,
          walletAddress: wallet.address,
        },
        ...{
          chain: wallet.chain,
          accountId: account.id,
          account: account.label,
          network: network.key,
        },
        ...{
          networkName: network.name,
          address: request.address.trim(),
          memo: request.memo,
          source: "manual",
        },
      };
      const refused = store(list.rows, row);
      return refused ? Promise.reject(refused) : Promise.resolve(row.id);
    },
    clear: (exchange, ids) => {
      const list = of(exchange);
      let cleared = 0;
      list.rows = list.rows.map((r) => {
        if (!ids.includes(r.id) || r.address === null) return r;
        cleared += 1;
        return { ...r, address: null, memo: null, source: null };
      });
      return Promise.resolve(cleared);
    },
    pickFile: () => Promise.resolve({ name: DEMO_CSV.file, lines: DEMO_CSV.lines }),
    importFile: () => {
      if (overlay === "csv-loading") {
        tell(importers, 46, 100);
        return new Promise(() => undefined);
      }
      tell(importers, DEMO_CSV.lines, DEMO_CSV.lines);
      return Promise.resolve(overlay === "csv-allrejected" ? ALL_REJECTED : REPORT);
    },
    cancelImport: () => Promise.resolve(),
    forgetFile: () => Promise.resolve(),
    pull: (exchange) => {
      if (NO_API.has(exchange)) return Promise.reject("PullUnsupported");
      if (overlay === "pull-loading") {
        tell(pullers, DEMO_PULL.done, DEMO_PULL.total);
        return new Promise(() => undefined);
      }
      tell(pullers, DEMO_PULL.total, DEMO_PULL.total);
      return Promise.resolve(PULLED);
    },
    onImportProgress: listen(importers),
    onPullProgress: listen(pullers),
  };
}
