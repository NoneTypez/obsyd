import type { RouteObject } from "react-router";
import { cardTitle } from "../modules/exchanges/card/card-route";
import { ExchangePage } from "../modules/exchanges/card/ExchangePage";
import { PluginPage } from "../modules/plugins/page/PluginPage";
import { ProfilePage } from "../modules/profiles/page/ProfilePage";
import { ProjectPage } from "../modules/projects/page/ProjectPage";
import { BatchPage } from "../modules/wallets/batch/BatchPage";
import { sectionPath, sectionTitleKey } from "./sections";

/** The head of a page that a route sets: the title key, or a title of its own with the way back (E03). */
export interface PageHandle {
  titleKey: string;
  titleOf?: (params: Record<string, string | undefined>) => string | undefined;
  /** The page names itself with `PageOwnTitle` (a profile is named by its data, P03). */
  titleFromPage?: true;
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

// The page of one profile under the profiles section (P03): «← All profiles / Farm 014».
const PROFILE_PAGE: RouteObject = {
  path: "profiles/:profile/:tab?",
  element: <ProfilePage />,
  handle: {
    titleKey: sectionTitleKey("profiles"),
    titleFromPage: true,
    parent: { titleKey: "pr.back", path: sectionPath("profiles") },
  } satisfies PageHandle,
};

// The card of one project under the projects section (J02): «← All projects / Nebula L2».
const PROJECT_PAGE: RouteObject = {
  path: "projects/:project/:tab?",
  element: <ProjectPage />,
  handle: {
    titleKey: sectionTitleKey("projects"),
    titleFromPage: true,
    parent: { titleKey: "pj.back", path: sectionPath("projects") },
  } satisfies PageHandle,
};

// The card of one plugin under the plugins section (PL05): «← Plugins / claim».
const PLUGIN_PAGE: RouteObject = {
  path: "plugins/:plugin",
  element: <PluginPage />,
  handle: {
    titleKey: sectionTitleKey("plugins"),
    titleFromPage: true,
    parent: { titleKey: "pl.back", path: sectionPath("plugins") },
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

/** The pages under a section that are not the section itself: the cards and the batch. */
export const CARD_ROUTES: RouteObject[] = [
  EXCHANGE_CARD,
  PROFILE_PAGE,
  PROJECT_PAGE,
  PLUGIN_PAGE,
  BATCH,
];
