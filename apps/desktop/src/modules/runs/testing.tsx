import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useLocation, useParams } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { RunRow, RunState, RunsService } from "../../core/runs-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { DEMO_RUN_OPTIONS, DEMO_RUN_PLAN, demoDryReport } from "../../core/stub/run-new-demo";
import { demoActive, demoHistory } from "../../core/stub/runs-demo";
import type { RunsPreset } from "../../core/stub/stub-runs";
import { PageActionsSlot } from "../../ui/PageHead";
import { ToastProvider } from "../../ui/Toasts";
import { fakeCard } from "./card/fake-card";
import { RunsPage } from "./RunsPage";

type Spied = { [K in keyof RunsService]: ReturnType<typeof vi.fn> & RunsService[K] };

/** The reference runs: the two that go on and the history. */
export function demoRuns(): RunRow[] {
  return [...demoActive(Date.now()), ...demoHistory("normal")];
}

/** The plan of the reference cut to `count` targets. */
const planOf = (count: number) => ({
  ...DEMO_RUN_PLAN,
  targets: DEMO_RUN_PLAN.targets.slice(0, count),
});

/**
 * A runs service that answers with the given runs and records its calls; `tell` plays the core's event. The trial
 * (RN03b) has checked `trial.done` targets of the last plan (all of them when null); `progress` tells it moved on.
 */
export function fakeRuns(rows: RunRow[] = demoRuns()) {
  const listeners = new Set<(runId: string, status: RunState) => void>();
  const heard = new Set<(trialId: string) => void>();
  const trial: { count: number; done: number | null } = { count: 0, done: null };
  const card = fakeCard();
  const service = {
    list: vi.fn(() => Promise.resolve(rows)),
    pause: vi.fn(() => Promise.resolve(null)),
    resume: vi.fn(() => Promise.resolve(null)),
    options: vi.fn(() => Promise.resolve(DEMO_RUN_OPTIONS)),
    plan: vi.fn((request: { count: number }) => Promise.resolve(planOf(request.count))),
    dryRun: vi.fn((request: { count: number }) => {
      trial.count = request.count;
      return Promise.resolve("trial");
    }),
    dryReport: vi.fn(() => {
      const plan = planOf(trial.count);
      return Promise.resolve(demoDryReport(plan, trial.done ?? plan.targets.length));
    }),
    cancelDry: vi.fn(() => Promise.resolve(null)),
    onDryProgress: vi.fn((listener: (trialId: string) => void) => {
      heard.add(listener);
      return () => heard.delete(listener);
    }),
    start: vi.fn(() => Promise.resolve("new-run")),
    like: vi.fn(() =>
      Promise.resolve({
        projectId: "helix",
        pluginId: "daily",
        limits: { maxUsd: "250.5", maxActions: 40, hours: 3 },
      }),
    ),
    ...card.service,
    onChange: vi.fn((listener: (runId: string, status: RunState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  } as Spied;
  const tell = (runId: string, status: RunState) => {
    for (const listener of listeners) listener(runId, status);
  };
  const progress = () => {
    for (const listener of heard) listener("trial");
  };
  return { service, tell, trial, progress, card: card.state, log: card.log };
}

/** The stub selection of a reference state of the runs screen. */
export function devState(state: string, runs: RunsPreset = { filter: "all" }): CoreServices["dev"] {
  return { screen: "runs", state, overlay: undefined, lang: "en", extra: {}, runs };
}

/** The wizard's place in these tests: what it was opened with. */
function Opened() {
  const location = useLocation();
  return <p>the wizard {JSON.stringify(location.state)}</p>;
}

/** The run card's place in these tests: which run it opened. */
function OpenedRun() {
  return <p>the card {useParams().run}</p>;
}

/** The journal's place in these tests: which run it opened on. */
function OpenedLog() {
  return <p>the log {JSON.stringify(useLocation().state)}</p>;
}

/** The runs page with the slot of the shell head, toasts, a language and services. */
export function openRuns(services: Partial<CoreServices>, lang: Lang = "en") {
  const router = createMemoryRouter(
    [
      { path: "/runs", element: <RunsPage /> },
      { path: "/runs/new", element: <Opened /> },
      { path: "/runs/:run", element: <OpenedRun /> },
      { path: "/log", element: <OpenedLog /> },
    ],
    { initialEntries: ["/runs"] },
  );
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <ToastProvider>
          <PageActionsSlot>
            {(slot) => (
              <>
                {slot}
                <RouterProvider router={router} />
              </>
            )}
          </PageActionsSlot>
        </ToastProvider>
      </I18nProvider>
    </ServicesProvider>,
  );
}
