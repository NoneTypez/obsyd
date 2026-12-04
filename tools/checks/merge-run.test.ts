import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { duration, failed, report, runPart, skipped, tail } from "./merge-run.ts";

const node = (code: string) => ({ cmd: process.execPath, args: ["-e", code] });

describe("check:merge parts", () => {
  it("runs the steps in order into the part's own log", async () => {
    const logs = mkdtempSync(join(tmpdir(), "check-merge-"));
    const part = {
      name: "two",
      steps: [node("console.log('first')"), node("console.error('second')")],
    };
    const outcome = await runPart(part, process.cwd(), logs);
    expect(outcome.status).toBe("ok");
    const log = readFileSync(join(logs, "two.log"), "utf8");
    expect(log.indexOf("first")).toBeGreaterThan(-1);
    expect(log.indexOf("second")).toBeGreaterThan(log.indexOf("first"));
  });

  it("stops at the first failing step and keeps the end of its log", async () => {
    const logs = mkdtempSync(join(tmpdir(), "check-merge-"));
    const steps = [node("console.log('broken'); process.exit(3)"), node("console.log('never')")];
    const outcome = await runPart({ name: "bad", steps }, process.cwd(), logs);
    expect(outcome.status).toBe("failed");
    expect(outcome.note).toContain("broken");
    expect(readFileSync(join(logs, "bad.log"), "utf8")).not.toContain("never");
  });

  it("fails a part whose program does not exist", async () => {
    const logs = mkdtempSync(join(tmpdir(), "check-merge-"));
    const outcome = await runPart(
      { name: "none", steps: [{ cmd: "obsyd-no-such-tool", args: [] }] },
      ".",
      logs,
    );
    expect(outcome.status).toBe("failed");
  });

  it("keeps the last lines only", () => {
    expect(tail("a\nb\nc\nd\n", 2)).toBe("c\nd");
    expect(tail("one", 40)).toBe("one");
  });

  it("writes the time in seconds, then minutes", () => {
    expect(duration(12.4)).toBe("12 s");
    expect(duration(167)).toBe("2 min 47 s");
  });

  it("names a skipped part and the log of a failed one", () => {
    const outcomes = [
      { name: "lint", status: "ok" as const, seconds: 5 },
      { name: "vitest", status: "failed" as const, seconds: 100, note: "1 test failed" },
      skipped("rust", "no change for Rust"),
    ];
    const text = report(outcomes, "/logs");
    expect(text).toContain("rust    skipped  no change for Rust");
    expect(text).toContain(
      `vitest failed, last lines of ${join("/logs", "vitest.log")}:\n1 test failed`,
    );
    expect(failed(outcomes)).toBe(true);
    expect(failed([outcomes[0], outcomes[2]].filter((o) => o !== undefined))).toBe(false);
  });
});
