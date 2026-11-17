import { createHashRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import type { ScreenSelection } from "../core/stub/dev-params";
import { Shell } from "./Shell";
import { isSectionId, SECTION_IDS, type SectionId, sectionPath, sectionTitleKey } from "./sections";

const HOME = sectionPath("dashboard");

// The dev pages exist only in `pnpm dev` and in the stub build mode; a production build drops them.
const STUB = import.meta.env.DEV || import.meta.env.MODE === "stub";

// Nine sections under one shell. Each page is an empty stub for now: the title comes from the route.
function sectionRoute(id: SectionId, dev: ScreenSelection | undefined): RouteObject {
  const route: RouteObject = { path: id, handle: { titleKey: sectionTitleKey(id) } };
  // The reference `kit` board fills the dashboard, so that the rail keeps "Dashboard" highlighted.
  if (STUB && id === "dashboard" && dev?.screen === "kit") {
    route.handle = { titleKey: "kit.title" };
    route.lazy = async () => ({ Component: (await import("./dev/KitPage")).KitPage });
  }
  return route;
}

function devRoutes(dev: ScreenSelection | undefined): RouteObject[] {
  if (!STUB || !dev) return [];
  return [
    {
      path: "dev/components",
      handle: { titleKey: sectionTitleKey("dashboard") },
      lazy: async () => ({
        Component: (await import("./dev/ComponentsPlayground")).ComponentsPlayground,
      }),
    },
  ];
}

function buildRoutes(dev: ScreenSelection | undefined): RouteObject[] {
  return [
    {
      path: "/",
      element: <Shell />,
      children: [
        { index: true, element: <Navigate to={HOME} replace /> },
        ...SECTION_IDS.map((id) => sectionRoute(id, dev)),
        ...devRoutes(dev),
        { path: "*", element: <Navigate to={HOME} replace /> },
      ],
    },
  ];
}

export type AppRouter = ReturnType<typeof createHashRouter>;

/** The application router: hash routes in the app, memory routes in tests. `dev` is the stub core's selection. */
export function createAppRouter(
  kind: "hash" | "memory",
  initialPath: string = HOME,
  dev?: ScreenSelection,
): AppRouter {
  const routes = buildRoutes(dev);
  return kind === "hash"
    ? createHashRouter(routes)
    : createMemoryRouter(routes, { initialEntries: [initialPath] });
}

/** Where the stub core starts: the section that the reference screen names, otherwise the dashboard. */
export function initialRoute(dev: ScreenSelection | undefined): string {
  return dev && isSectionId(dev.screen) ? sectionPath(dev.screen) : HOME;
}
