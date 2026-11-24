import { createHashRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import type { ScreenSelection } from "../core/stub/dev-params";
import { LockLayout } from "../modules/access/LockWatcher";
import { ACCESS_SCREENS, accessRoute } from "../modules/access/routes";
import { VaultGate } from "../modules/access/vault-state";
import { cardTitle } from "../modules/exchanges/card/card-route";
import { ExchangePage } from "../modules/exchanges/card/ExchangePage";
import { ExchangesPage } from "../modules/exchanges/ExchangesPage";
import { ProfilesPage } from "../modules/profiles/ProfilesPage";
import { BatchPage } from "../modules/wallets/batch/BatchPage";
import { WalletsPage } from "../modules/wallets/WalletsPage";
import { Shell } from "./Shell";
import { isSectionId, SECTION_IDS, type SectionId, sectionPath, sectionTitleKey } from "./sections";

const HOME = sectionPath("dashboard");
const UNLOCKED = ["Unlocked"] as const;

// The dev pages exist only in `pnpm dev` and in the stub build mode; a production build drops them.
const STUB = import.meta.env.DEV || import.meta.env.MODE === "stub";

// The sections that have their page; the others are empty stubs until their module task.
const PAGES: Partial<Record<SectionId, () => React.JSX.Element>> = {
  exchanges: ExchangesPage,
  profiles: ProfilesPage,
  wallets: WalletsPage,
};

/** The head of a page that a route sets: the title key, or a title of its own with the way back (E03). */
export interface PageHandle {
  titleKey: string;
  titleOf?: (params: Record<string, string | undefined>) => string | undefined;
  parent?: { titleKey: string; path: string };
}

// The card of one exchange under the exchanges section (E03): «← Exchanges / Binance».
const EXCHANGE_CARD: RouteObject = {
  path: "exchanges/:exchange/:tab?",
  element: <ExchangePage />,
  handle: {
    titleKey: sectionTitleKey("exchanges"),
    titleOf: cardTitle,
    parent: { titleKey: sectionTitleKey("exchanges"), path: sectionPath("exchanges") },
  } satisfies PageHandle,
};

// The batch under the wallets section (B01): «← Wallets / Batch send».
const BATCH: RouteObject = {
  path: "wallets/batch",
  element: <BatchPage />,
  handle: {
    titleKey: "wl.batch.title",
    parent: { titleKey: sectionTitleKey("wallets"), path: sectionPath("wallets") },
  } satisfies PageHandle,
};

// Nine sections under one shell; the title comes from the route.
function sectionRoute(id: SectionId, dev: ScreenSelection | undefined): RouteObject {
  const route: RouteObject = { path: id, handle: { titleKey: sectionTitleKey(id) } };
  const Page = PAGES[id];
  if (Page) route.element = <Page />;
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
            EXCHANGE_CARD,
            BATCH,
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

function isAccessScreen(screen: string | undefined): screen is (typeof ACCESS_SCREENS)[number] {
  return (ACCESS_SCREENS as readonly (string | undefined)[]).includes(screen);
}

/** Where the stub core starts: the access or section screen that the reference names, otherwise the dashboard. */
export function initialRoute(dev: ScreenSelection | undefined): string {
  if (dev && isAccessScreen(dev.screen)) return `/access/${dev.screen}`;
  if (STUB && dev?.screen === "brand") return "/dev/brand";
  if (dev?.screen === "batch") return "/wallets/batch";
  if (dev?.screen === "exchange") {
    const tab =
      dev.extra.tab === undefined || dev.extra.tab === "accounts" ? "" : `/${dev.extra.tab}`;
    return `/exchanges/${dev.extra.ex ?? "binance"}${tab}`;
  }
  return dev && isSectionId(dev.screen) ? sectionPath(dev.screen) : HOME;
}
