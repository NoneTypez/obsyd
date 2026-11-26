import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import type { ProjectRow, ProjectsService } from "../../core/projects-service";
import { type CoreServices, ServicesProvider } from "../../core/services";
import { demoPlugins, demoTasks } from "../../core/stub/project-page-demo";
import { DEMO_NOTES, demoMatrix, demoVolume } from "../../core/stub/project-progress-demo";
import { demoProjects } from "../../core/stub/projects-demo";
import type { ProjectsPreset } from "../../core/stub/stub-projects";
import { PageActionsSlot } from "../../ui/PageHead";
import { ProjectsPage } from "./ProjectsPage";

type Spied = { [K in keyof ProjectsService]: ReturnType<typeof vi.fn> & ProjectsService[K] };

/** A projects service that answers with the reference projects (or the given ones) and records its calls. */
export function fakeProjects(rows: ProjectRow[] = demoProjects("normal")): Spied {
  return {
    list: vi.fn(() => Promise.resolve(rows)),
    create: vi.fn(() => Promise.resolve("pj-new")),
    update: vi.fn(() => Promise.resolve(null)),
    remove: vi.fn(() => Promise.resolve(null)),
    page: vi.fn(() =>
      Promise.resolve({ tasks: demoTasks("normal"), plugins: demoPlugins(), notes: DEMO_NOTES }),
    ),
    addTask: vi.fn(() => Promise.resolve("task-new")),
    updateTask: vi.fn(() => Promise.resolve(null)),
    removeTask: vi.fn(() => Promise.resolve(null)),
    moveTask: vi.fn(() => Promise.resolve(null)),
    progress: vi.fn(() => Promise.resolve(demoMatrix("normal"))),
    markDone: vi.fn(() => Promise.resolve({ added: true })),
    volume: vi.fn(() => Promise.resolve(demoVolume("normal"))),
    saveNotes: vi.fn(() => Promise.resolve(null)),
  } as Spied;
}

/** The stub selection of a reference state of the projects screen. */
export function devState(state: string, projects: ProjectsPreset): CoreServices["dev"] {
  return { screen: "projects", state, overlay: undefined, lang: "en", extra: {}, projects };
}

/** The projects page with the slot of the shell head, a language and services. */
export function openProjects(services: Partial<CoreServices>, lang: Lang = "en") {
  const router = createMemoryRouter([{ path: "/projects", element: <ProjectsPage /> }], {
    initialEntries: ["/projects"],
  });
  const view = render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <PageActionsSlot>
          {(slot) => (
            <>
              {slot}
              <RouterProvider router={router} />
            </>
          )}
        </PageActionsSlot>
      </I18nProvider>
    </ServicesProvider>,
  );
  return { ...view, router };
}
