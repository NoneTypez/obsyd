import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DryRunReport, RunRequest, RunsService } from "../../../core/runs-service";
import { useDryRun } from "./use-dry-run";

const REQUEST: RunRequest = {
  projectId: "nebula",
  pluginId: "claim",
  on: "profiles",
  groupId: null,
  count: 2,
};

function report(done: number, change: Partial<DryRunReport> = {}): DryRunReport {
  return {
    done,
    total: 2,
    going: done < 2,
    finished: done === 2,
    spend: { raw: "0", decimals: 0 },
    gas: { raw: "0", decimals: 0 },
    targets: [],
    ...change,
  };
}

function service(reports: DryRunReport[]) {
  let heard: ((trialId: string) => void) | null = null;
  let trials = 0;
  const fake = {
    dryRun: vi.fn(() => Promise.resolve(`trial-${++trials}`)),
    dryReport: vi.fn(() => Promise.resolve(reports.shift() ?? report(2))),
    cancelDry: vi.fn(() => Promise.resolve(null)),
    onDryProgress: vi.fn((listener: (trialId: string) => void) => {
      heard = listener;
      return () => {
        heard = null;
      };
    }),
  };
  const tell = (trialId: string) => heard?.(trialId);
  return { fake: fake as unknown as RunsService, calls: fake, tell };
}

function mount(svc: RunsService, request: RunRequest | null) {
  return renderHook((props: { request: RunRequest | null }) => useDryRun(svc, props.request), {
    initialProps: { request },
    reactStrictMode: true,
  });
}

describe("the trial of the preview (RN03b)", () => {
  it("asks nothing without a plan to check", () => {
    const { fake, calls } = service([]);
    const { result } = mount(fake, null);
    expect(result.current.state).toEqual({ kind: "off" });
    expect(calls.dryRun).not.toHaveBeenCalled();
  });

  it("checks the plan, reads again on progress and is ready at the end", async () => {
    const { fake, calls, tell } = service([report(1), report(1), report(2)]);
    const { result } = mount(fake, REQUEST);
    await waitFor(() => expect(result.current.state.kind).toBe("checking"));
    expect(calls.dryRun).toHaveBeenLastCalledWith(REQUEST);
    const trial = (await calls.dryRun.mock.results.at(-1)?.value) as string;
    await act(async () => tell(trial));
    await act(async () => tell(trial));
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    expect(result.current.state).toMatchObject({ kind: "ready", report: { done: 2 } });
  });

  it("stops the trial when the preview is left before it ends", async () => {
    const { fake, calls } = service([report(1), report(1)]);
    const view = mount(fake, REQUEST);
    await waitFor(() => expect(view.result.current.state.kind).toBe("checking"));
    const trial = (await calls.dryRun.mock.results.at(-1)?.value) as string;
    view.rerender({ request: null });
    expect(calls.cancelDry).toHaveBeenCalledWith(trial);
    expect(view.result.current.state).toEqual({ kind: "off" });
  });

  it("is an error when the trial stops short or cannot start, and «Retry» checks again", async () => {
    const { fake, calls } = service([report(1, { going: false, finished: false })]);
    const { result } = mount(fake, REQUEST);
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    const asked = calls.dryRun.mock.calls.length;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.state.kind).toBe("ready"));
    expect(calls.dryRun.mock.calls.length).toBeGreaterThan(asked);

    calls.dryRun.mockImplementation(() => Promise.reject({ kind: "PluginDisabled" }));
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
  });
});
