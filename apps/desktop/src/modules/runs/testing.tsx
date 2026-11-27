import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { RunRow, RunState, RunsService } from "../../core/runs-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { demoActive, demoHistory } from "../../core/stub/runs-demo";
import type { RunsPreset } from "../../core/stub/stub-runs";
import { PageActionsSlot } from "../../ui/PageHead";
import { ToastProvider } from "../../ui/Toasts";
import { RunsPage } from "./RunsPage";

type Spied = { [K in keyof RunsService]: ReturnType<typeof vi.fn> & RunsService[K] };

/** The reference runs: the two that go on and the history. */
export function demoRuns(): RunRow[] {
  return [...demoActive(Date.now()), ...demoHistory("normal")];
}

/** A runs service that answers with the given runs and records its calls; `tell` plays the core's event. */
export function fakeRuns(rows: RunRow[] = demoRuns()) {
  const listeners = new Set<(runId: string, status: RunState) => void>();
  const service = {
    list: vi.fn(() => Promise.resolve(rows)),
    pause: vi.fn(() => Promise.resolve(null)),
    resume: vi.fn(() => Promise.resolve(null)),
    onChange: vi.fn((listener: (runId: string, status: RunState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  } as Spied;
  const tell = (runId: string, status: RunState) => {
    for (const listener of listeners) listener(runId, status);
  };
  return { service, tell };
}

/** The stub selection of a reference state of the runs screen. */
export function devState(state: string, runs: RunsPreset = { filter: "all" }): CoreServices["dev"] {
  return { screen: "runs", state, overlay: undefined, lang: "en", extra: {}, runs };
}

/** The runs page with the slot of the shell head, toasts, a language and services. */
export function openRuns(services: Partial<CoreServices>, lang: Lang = "en") {
  const router = createMemoryRouter([{ path: "/runs", element: <RunsPage /> }], {
    initialEntries: ["/runs"],
  });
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
