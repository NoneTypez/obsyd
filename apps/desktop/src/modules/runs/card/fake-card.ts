import { vi } from "vitest";
import type { RunLogLine } from "../../../core/runs-service";
import { demoRunDetail, demoRunLog } from "../../../core/stub/run-detail-demo";

/**
 * The run card's part of the fake (RN04): the reference running run and its log; `state.more` are the lines after
 * the log's newest, `log` plays the core's event of a new line.
 */
export function fakeCard() {
  const logged = new Set<(runId: string) => void>();
  const state = {
    detail: demoRunDetail("running", Date.now()),
    lines: demoRunLog("running"),
    more: [] as RunLogLine[],
  };
  const service = {
    detail: vi.fn(() => Promise.resolve(state.detail)),
    log: vi.fn((_runId: string, cursor: { before?: number; after?: number }) => {
      const lines = cursor.after === undefined ? state.lines : state.more;
      const last = lines[lines.length - 1];
      return Promise.resolve({
        lines,
        oldest: lines[0]?.seq ?? null,
        newest: last?.seq ?? null,
        more: false,
      });
    }),
    stop: vi.fn(() => Promise.resolve(null)),
    retryFailed: vi.fn(() => Promise.resolve(3)),
    followUp: vi.fn(() => Promise.resolve("follow-up")),
    going: vi.fn(() => Promise.resolve([])),
    onLog: vi.fn((listener: (runId: string) => void) => {
      logged.add(listener);
      return () => logged.delete(listener);
    }),
  };
  const log = (runId: string) => {
    for (const listener of logged) listener(runId);
  };
  return { service, state, log };
}
