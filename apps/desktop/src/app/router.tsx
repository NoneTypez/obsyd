import { createHashRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import type { ScreenSelection } from "../core/stub/dev-params";
import { LockLayout } from "../modules/access/LockWatcher";
import { accessRoute } from "../modules/access/routes";
import { VaultGate } from "../modules/access/vault-state";
import { DashboardPage } from "../modules/dashboard/DashboardPage";
import { ExchangesPage } from "../modules/exchanges/ExchangesPage";
import { LogPage } from "../modules/log/LogPage";
import { PluginsPage } from "../modules/plugins/PluginsPage";
import { ProfilesPage } from "../modules/profiles/ProfilesPage";
import { ProjectsPage } from "../modules/projects/ProjectsPage";
import { RunsPage } from "../modules/runs/RunsPage";
import { SettingsPage } from "../modules/settings/SettingsPage";
import { WalletsPage } from "../modules/wallets/WalletsPage";
import { CARD_ROUTES } from "./card-routes";
import { Shell } from "./Shell";
import { SECTION_IDS, type SectionId, sectionPath, sectionTitleKey } from "./sections";

const HOME = sectionPath("dashboard");
const UNLOCKED = ["Unlocked"] as const;

// The dev pages exist only in `pnpm dev` and in the stub build mode; a production build drops them.
const STUB = import.meta.env.DEV || import.meta.env.MODE === "stub";

// The page of each section (since B03 every section has one).
const PAGES: Partial<Record<SectionId, () => React.JSX.Element>> = {
  dashboard: DashboardPage,
  exchanges: ExchangesPage,
  log: LogPage,
  profiles: ProfilesPage,
  plugins: PluginsPage,
  projects: ProjectsPage,
  runs: RunsPage,
  settings: SettingsPage,
  wallets: WalletsPage,
};

export type { PageHandle } from "./card-routes";

// Nine sections under one shell; the title comes from the route.
function sectionRoute(id: SectionId, dev: ScreenSelection | undefined): RouteObject {
  // The settings name their tab in the path (S01); the general tab is the bare path.
  const path = id === "settings" ? "settings/:tab?" : id;
  const route: RouteObject = { path, handle: { titleKey: sectionTitleKey(id) } };
  // The reference `kit` board fills the dashboard, so that the rail keeps "Dashboard" highlighted.
  if (STUB && id === "dashboard" && dev?.screen === "kit") {
    route.handle = { titleKey: "kit.title" };
    route.lazy = async () => ({ Component: (await import("./dev/KitPage")).KitPage });
    return route;
  }
  const Page = PAGES[id];
  if (Page) route.element = <Page />;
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
    {
      // The reference `brand` screen: the marks on their grounds, outside the nine sections (Q06).
      path: "dev/brand",
      handle: { titleKey: "brand.title" },
      lazy: async () => ({ Component: (await import("./dev/BrandPage")).BrandPage }),
    },
  ];
}

function buildRoutes(dev: ScreenSelection | undefined): RouteObject[] {
  return [
    {
      // The watcher of the vault state sits above both the access screens and the shell (A02).
      element: <LockLayout />,
      children: [
        accessRoute(),
        {
          path: "/",
          // The shell opens only on an unlocked vault; otherwise the first run or the unlock screen (A01).
          element: (
            <VaultGate allow={UNLOCKED}>
              <Shell />
            </VaultGate>
          ),
          children: [
            { index: true, element: <Navigate to={HOME} replace /> },
            ...SECTION_IDS.map((id) => sectionRoute(id, dev)),
            ...CARD_ROUTES,
            ...devRoutes(dev),
            { path: "*", element: <Navigate to={HOME} replace /> },
          ],
        },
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

export { initialRoute } from "./initial-route";
