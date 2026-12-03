import { describe, expect, it } from "vitest";
import type { LogEventsPage, LogLine } from "../../../core/log-service";
import { lineSource, RECENT_LINES, recentLines, tileText } from "./log-view";

const line = (seq: number, over: Partial<LogLine> = {}): LogLine => ({
  seq,
  at: "2026-11-13T21:42:00",
  level: "info",
  source: "run",
  run: { id: "r2", project: "Helix Lend", plugin: "daily" },
  step: "daily",
  event: "itemDone",
  vars: [],
  target: "Farm 011",
  attempt: 1,
  unread: false,
  ...over,
});

const t = (key: string, vars?: Record<string, string | number>) =>
  `${key}${vars ? JSON.stringify(vars) : ""}`;

describe("the recent log tile (B04)", () => {
  it("shows the newest lines first, at most the tile's number", () => {
    const lines = Array.from({ length: RECENT_LINES + 5 }, (_, i) => line(i + 1));
    const page: LogEventsPage = {
      lines,
      total: lines.length,
      oldest: 1,
      newest: lines.length,
      more: false,
    };
    const shown = recentLines(page);
    expect(shown).toHaveLength(RECENT_LINES);
    expect(shown[0]?.seq).toBe(lines.length);
  });

  it("names a line of a run «Run» and any other «Data»", () => {
    expect(lineSource(line(1))).toBe("run");
    expect(lineSource(line(1, { source: "data", run: null }))).toBe("data");
    expect(lineSource(line(1, { source: "data" }))).toBe("run");
  });

  it("says a run line with the run's name, in the tile's words where it has them", () => {
    const retry = line(1, {
      level: "warn",
      event: "retry",
      vars: [
        { name: "n", value: "2" },
        { name: "err", value: "gas" },
      ],
    });
    expect(tileText(retry, t, "en")).toBe(
      'dash.log.evt.retry{"run":"Helix Lend · daily","n":"2","err":"rn.err.gas","profile":"Farm 011"}',
    );
    expect(tileText(line(2), t, "en")).toBe(
      'Helix Lend · daily: rn.ev.itemDone{"profile":"Farm 011"}',
    );
    const data = line(3, { source: "data", run: null, event: "rpc", target: null });
    expect(tileText(data, t, "en")).toBe('dash.log.evt.rpc{"run":""}');
  });
});
