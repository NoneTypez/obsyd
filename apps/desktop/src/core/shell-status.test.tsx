import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { LogService } from "./log-service";
import type { GoingRun, RunState, RunsService } from "./runs-service";
import { type CoreServices, ServicesProvider } from "./services";
import { useShellStatus } from "./shell-status";

const NOW = Date.UTC(2026, 10, 13, 21, 42);

const GOING: GoingRun = {
  id: "r1",
  project: "Nebula L2",
  plugin: "claim",
  status: "running",
  actions: { done: 62, total: 100 },
  spent: { raw: "412005", decimals: 3 },
  limit: { raw: "800", decimals: 0 },
  deadline: new Date(NOW + 84 * 60_000).toISOString(),
  targets: { done: 31, total: 50 },
};

function wrap(services: Partial<CoreServices>) {
  return (props: { children: ReactNode }) => (
    <ServicesProvider services={services}>{props.children}</ServicesProvider>
  );
}

function liveRuns(rows: GoingRun[]) {
  let heard: ((runId: string, status: RunState) => void) | undefined;
  const runs = {
    going: vi.fn(() => Promise.resolve(rows)),
    onChange: vi.fn((listener: (runId: string, status: RunState) => void) => {
      heard = listener;
      return () => undefined;
    }),
  } as unknown as RunsService;
  return { runs, tell: (status: RunState) => heard?.("r1", status) };
}

describe("the rail counter and the auto-lock runs (RN04, Q99 item 7)", () => {
  it("takes the stub core's reference counters as they are", () => {
    const shell = { runsActive: 2, logErrors: 3 };
    const { result } = renderHook(() => useShellStatus(NOW), { wrapper: wrap({ shell }) });
    expect(result.current).toBe(shell);
  });

  it("reads the runs that go on from the core and again on each change", async () => {
    const { runs, tell } = liveRuns([GOING]);
    const { result } = renderHook(() => useShellStatus(NOW), { wrapper: wrap({ runs }) });
    await waitFor(() => expect(result.current.runsActive).toBe(1));
    expect(result.current.runs?.[0]).toEqual({
      id: "r1",
      project: "Nebula L2",
      plugin: "claim",
      done: 62,
      total: 100,
      spentCents: 41201n,
      limitCents: 80000n,
      minutesLeft: 84,
    });
    await act(async () => tell("done"));
    expect(runs.going).toHaveBeenCalledTimes(2);
  });

  it("counts nothing without a core", () => {
    const { result } = renderHook(() => useShellStatus(NOW), { wrapper: wrap({}) });
    expect(result.current).toEqual({ runsActive: 0, logErrors: 0 });
  });
});

describe("the rail counter of the journal (L01)", () => {
  it("counts the unread errors of the core and reads them again on each change", async () => {
    let unread = 3;
    let heard: (() => void) | undefined;
    const log = {
      counts: vi.fn(() => Promise.resolve({ events: 39, audit: 15, unread })),
      onChange: vi.fn((listener: () => void) => {
        heard = listener;
        return () => undefined;
      }),
    } as unknown as LogService;
    const { runs } = liveRuns([]);
    const { result } = renderHook(() => useShellStatus(NOW), { wrapper: wrap({ runs, log }) });
    await waitFor(() => expect(result.current.logErrors).toBe(3));
    expect(log.counts).toHaveBeenCalledWith(null);
    unread = 0;
    act(() => heard?.());
    await waitFor(() => expect(result.current.logErrors).toBe(0));
  });
});
