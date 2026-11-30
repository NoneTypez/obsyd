import type { AuditAction, AuditObject, AuditResult, AuditRow, AuditWhy } from "../log-service";
import { rng } from "./project-progress-demo";

// The audit of the reference, as prototype/data.js builds it (module 8: `AUD`, `audFiller`), in the core's terms: a
// kind, an object by the names its ids stand for, a result. Times have no zone. `log-demo.test.ts` compares.

/** The records the reference says the «many» audit has. */
export const AUDIT_MANY_TOTAL = 1806;
const WINDOW = 400;
const BACKUP = "obsyd-backup-2026-11-10";

type Obj =
  | "walletKey"
  | "accountSecret"
  | "wallets"
  | "backup"
  | "logRuns"
  | "exchange"
  | "permit"
  | "vault";
type Vars = { name?: string; run?: string; limit?: number };
type AudRecord = [
  string,
  string,
  Obj,
  Vars,
  "ok" | "denied" | "failed",
  ("password" | "key" | undefined)?,
];

const AUD: AudRecord[] = [
  ["2026-11-13T21:15:00", "export", "logRuns", {}, "ok"],
  ["2026-11-13T19:50:00", "permit", "permit", { run: "Helix Lend · daily", limit: 30000 }, "ok"],
  ["2026-11-13T19:12:00", "reveal", "walletKey", { name: "Farm 014 · EVM" }, "ok"],
  ["2026-11-13T19:11:00", "reveal", "walletKey", { name: "Farm 014 · EVM" }, "denied", "password"],
  ["2026-11-13T17:06:00", "permit", "permit", { run: "Nebula L2 · claim", limit: 80000 }, "ok"],
  ["2026-11-13T16:40:00", "export", "wallets", {}, "ok"],
  [
    "2026-11-13T14:10:00",
    "permit",
    "permit",
    { run: "Orbit Bridge · bridge", limit: 150000 },
    "ok",
  ],
  ["2026-11-13T13:48:00", "connect", "exchange", { name: "Bybit · main" }, "ok"],
  ["2026-11-13T13:44:00", "connect", "exchange", { name: "OKX · main" }, "failed", "key"],
  ["2026-11-12T22:05:00", "reveal", "accountSecret", { name: "Farm 022 · Discord" }, "ok"],
  ["2026-11-12T21:30:00", "export", "backup", { name: BACKUP }, "ok"],
  ["2026-11-11T21:15:00", "permit", "permit", { run: "Aster Vault · form", limit: 20000 }, "ok"],
  ["2026-11-11T09:10:00", "password", "vault", {}, "ok"],
  ["2026-11-10T20:02:00", "export", "backup", { name: BACKUP }, "ok"],
  ["2026-11-10T19:55:00", "connect", "exchange", { name: "Binance · main" }, "ok"],
];

const split = (name = "") => {
  const at = name.lastIndexOf(" · ");
  return at < 0 ? [name, ""] : [name.slice(0, at), name.slice(at + 3)];
};

/** Cents as the exact dollars of a permit (`300`, `1500`). */
const usd = (cents = 0) => ({ raw: String(cents / 100), decimals: 0 });

function objectOf(obj: Obj, vars: Vars): AuditObject {
  const [owner = "", part = ""] = split(vars.name);
  switch (obj) {
    case "walletKey":
      return {
        kind: "walletKey",
        wallet: { profile: owner, label: "", address: "", chain: part.toLowerCase() },
      };
    case "accountSecret":
      return { kind: "account", account: { profile: owner, service: part.toLowerCase() } };
    case "wallets":
      return { kind: "export", set: "wallets" };
    case "logRuns":
      return { kind: "export", set: "run_events" };
    case "backup":
      return { kind: "backup", name: vars.name ?? "" };
    case "exchange":
      return { kind: "exchange", exchange: owner, account: part };
    case "permit": {
      const [project = "", plugin = null] = split(vars.run);
      return { kind: "permit", run: { kind: "project", project, plugin }, limit: usd(vars.limit) };
    }
    default:
      return { kind: "vault" };
  }
}

const ACTION: Record<string, AuditAction> = { password: "rekey" };
const WHY: Record<string, AuditWhy> = { password: "unconfirmed", key: "keyRefused" };

function row(record: AudRecord, seq: number): AuditRow {
  const [at, action, obj, vars, result, why] = record;
  return {
    seq,
    at: `${at}.000`,
    action: ACTION[action] ?? (action as AuditAction),
    object: objectOf(obj, vars),
    result: result as AuditResult,
    why: why ? (WHY[why] ?? null) : null,
  };
}

type Kind = [string, Obj, string, string, "ok" | "denied"];
const KINDS: [Kind, ...Kind[]] = [
  ["reveal", "walletKey", "Farm 0", " · EVM", "ok"],
  ["export", "wallets", "", "", "ok"],
  ["permit", "permit", "", "", "ok"],
  ["connect", "exchange", "", "", "ok"],
  ["reveal", "accountSecret", "Farm 0", " · Telegram", "ok"],
  ["reveal", "walletKey", "Farm 0", " · EVM", "denied"],
];

/** One of a non-empty list by a draw in [0, 1). */
function pick<T>(list: readonly [T, ...T[]], draw: number): T {
  return list[Math.floor(draw * list.length)] ?? list[0];
}

function filler(): AudRecord[] {
  const start = Date.parse("2026-11-10T19:55:00Z");
  return Array.from({ length: WINDOW - AUD.length }, (_, i) => {
    const r = rng(9100 + i);
    const [action, obj, before, after, result] = pick(KINDS, r());
    const n = String(1 + Math.floor(r() * 52)).padStart(2, "0");
    const vars: Vars =
      obj === "permit"
        ? {
            run: `${["Helix Lend", "Nebula L2", "Kite DEX"][i % 3]} · ${["daily", "claim", "swap"][i % 3]}`,
            limit: 10000 * (1 + (i % 9)),
          }
        : obj === "exchange"
          ? { name: `${["Binance", "Bybit", "KuCoin", "Gate"][i % 4]} · main` }
          : before
            ? { name: before + n + after }
            : {};
    const at = new Date(start - (i + 1) * 53 * 60_000).toISOString().slice(0, 19);
    return [at, action, obj, vars, result, result === "denied" ? "password" : undefined];
  });
}

/** The audit of a state, newest first, each record numbered by its place (the newest has the highest). */
export function demoAudit(size: "normal" | "many"): AuditRow[] {
  const all = size === "many" ? [...AUD, ...filler()] : AUD;
  return all.map((record, i) => row(record, all.length - i));
}
