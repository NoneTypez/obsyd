import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { AuditObject, AuditRow, LogLine } from "../log-service";
import { AUDIT_MANY_TOTAL, demoAudit } from "./audit-demo";
import { demoLog, LOG_MANY_TOTAL } from "./log-demo";

interface ProtoEvent {
  iso: string;
  level: string;
  run: string;
  runLabel: string;
  step: string;
  key: string;
  vars: Record<string, string | number>;
  tile?: boolean;
  item: string;
  attempt: number;
  unread: boolean;
}
interface ProtoAudit {
  iso: string;
  action: string;
  obj: string;
  vars: { name?: string; run?: string; limit?: number };
  result: string;
  why: string;
}
interface ProtoData {
  logEvents: Record<"normal" | "long" | "many", ProtoEvent[]> & { manyTotal: number };
  auditEvents: Record<"normal" | "many", ProtoAudit[]> & { manyTotal: number };
}

// The prototype builds its demo data itself (data.js): the stub gives the same journal.
function prototype(): ProtoData {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: ProtoData } } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), context);
  const data = context.window.OBSYD?.data;
  if (!data) throw new Error("the prototype has no data");
  return data;
}

const ms = (at: string) => Date.parse(at.endsWith("Z") ? at : `${at}Z`);

function ours(line: LogLine) {
  const label = line.run ? [line.run.project, line.run.plugin].filter(Boolean).join(" · ") : "";
  return {
    at: ms(line.at),
    level: line.level,
    run: line.run?.id ?? "",
    label,
    step: line.step,
    key: line.event,
    target: line.target,
    attempt: line.attempt,
    unread: line.unread,
  };
}

function theirs(e: ProtoEvent) {
  const run = e.tile && !e.run ? "" : e.run;
  return {
    at: ms(e.iso),
    level: e.level,
    run,
    label: run ? e.runLabel : "",
    step: e.step,
    key: e.key,
    target: e.tile ? null : typeof e.vars.profile === "string" ? e.vars.profile : null,
    // The attempt its target was on (L02); a line about no target has none.
    attempt: e.attempt || null,
    unread: e.unread,
  };
}

/** What the audit tab names an object by, in the prototype's terms. */
function nameOf(object: AuditObject): string {
  switch (object.kind) {
    case "walletKey":
      return `${object.wallet?.profile} · ${object.wallet?.chain}`;
    case "account":
      return `${object.account?.profile} · ${object.account?.service}`;
    case "exchange":
      return `${object.exchange} · ${object.account}`;
    case "permit":
      return object.run.kind === "project"
        ? `${object.run.project} · ${object.run.plugin}|${object.limit?.raw}`
        : "";
    case "backup":
      return object.name;
    case "export":
      return object.set;
    default:
      return "";
  }
}

const SETS: Record<string, string> = { logRuns: "run_events", wallets: "wallets" };
const ACTIONS: Record<string, string> = { password: "rekey" };
const WHY: Record<string, string> = { password: "unconfirmed", key: "keyRefused" };

function auditTheirs(a: ProtoAudit) {
  const name =
    a.obj === "permit"
      ? `${a.vars.run}|${(a.vars.limit ?? 0) / 100}`
      : (SETS[a.obj] ?? a.vars.name ?? "");
  return {
    at: ms(a.iso),
    action: ACTIONS[a.action] ?? a.action,
    name: name.toLowerCase(),
    result: a.result,
    why: WHY[a.why] ?? null,
  };
}

function auditOurs(row: AuditRow) {
  return {
    at: ms(row.at),
    action: row.action,
    name: nameOf(row.object).toLowerCase(),
    result: row.result,
    why: row.why,
  };
}

describe("the demo journal (L01)", () => {
  const data = prototype();

  it.each(["normal", "long", "many"] as const)(
    "gives the %s run events of the prototype",
    (size) => {
      const lines = demoLog(size);
      expect(lines.map(ours)).toEqual(data.logEvents[size].map(theirs));
      expect(lines[0]?.seq).toBe(lines.length);
    },
  );

  it.each(["normal", "many"] as const)("gives the %s audit of the prototype", (size) => {
    expect(demoAudit(size).map(auditOurs)).toEqual(data.auditEvents[size].map(auditTheirs));
  });

  it("says the totals of the many state as the prototype does", () => {
    expect(LOG_MANY_TOTAL).toBe(data.logEvents.manyTotal);
    expect(AUDIT_MANY_TOTAL).toBe(data.auditEvents.manyTotal);
  });
});
