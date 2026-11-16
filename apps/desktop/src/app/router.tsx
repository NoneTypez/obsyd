import { createHashRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import type { ScreenSelection } from "../core/stub/dev-params";
import { Shell } from "./Shell";
import { isSectionId, SECTION_IDS, sectionPath, sectionTitleKey } from "./sections";

const HOME = sectionPath("dashboard");

// Nine sections under one shell. Each page is an empty stub for now: the title comes from the route.
const ROUTES: RouteObject[] = [
  {
    path: "/",
    element: <Shell />,
    children: [
      { index: true, element: <Navigate to={HOME} replace /> },
      ...SECTION_IDS.map((id) => ({ path: id, handle: { titleKey: sectionTitleKey(id) } })),
      { path: "*", element: <Navigate to={HOME} replace /> },
    ],
  },
];

export type AppRouter = ReturnType<typeof createHashRouter>;

/** The application router: hash routes in the app, memory routes in tests. */
export function createAppRouter(kind: "hash" | "memory", initialPath: string = HOME): AppRouter {
  return kind === "hash"
    ? createHashRouter(ROUTES)
    : createMemoryRouter(ROUTES, { initialEntries: [initialPath] });
}

/** Where the stub core starts: the section that the reference screen names, otherwise the dashboard. */
export function initialRoute(dev: ScreenSelection | undefined): string {
  return dev && isSectionId(dev.screen) ? sectionPath(dev.screen) : HOME;
}
