import type { ScreenSelection } from "../core/stub/dev-params";
import { ACCESS_SCREENS } from "../modules/access/routes";
import { isSectionId, sectionPath } from "./sections";

const HOME = sectionPath("dashboard");

// The dev pages exist only in `pnpm dev` and in the stub build mode; a production build drops them.
const STUB = import.meta.env.DEV || import.meta.env.MODE === "stub";

function isAccessScreen(screen: string | undefined): screen is (typeof ACCESS_SCREENS)[number] {
  return (ACCESS_SCREENS as readonly (string | undefined)[]).includes(screen);
}

/** Where the stub core starts: the access or section screen that the reference names, otherwise the dashboard. */
export function initialRoute(dev: ScreenSelection | undefined): string {
  if (dev && isAccessScreen(dev.screen)) return `/access/${dev.screen}`;
  if (STUB && dev?.screen === "brand") return "/dev/brand";
  if (dev?.screen === "batch") return "/wallets/batch";
  if (dev?.screen === "run-new") return "/runs/new";
  if (dev?.screen === "run") return "/runs/r1";
  if (dev?.screen === "profile") return profileRoute(dev);
  if (dev?.screen === "project") return projectRoute(dev);
  if (dev?.screen === "plugin") return `/plugins/${dev.extra.target ?? "claim"}`;
  if (dev?.screen === "settings") return settingsRoute(dev);
  if (dev?.screen === "exchange") {
    const tab =
      dev.extra.tab === undefined || dev.extra.tab === "accounts" ? "" : `/${dev.extra.tab}`;
    return `/exchanges/${dev.extra.ex ?? "binance"}${tab}`;
  }
  return dev && isSectionId(dev.screen) ? sectionPath(dev.screen) : HOME;
}

/** The reference profile card: «Farm 014» (the long name in the long state) on the tab of the state. */
function profileRoute(dev: ScreenSelection): string {
  const id = dev.state === "long" ? "l1" : "farm014";
  const tab =
    dev.extra.tab === undefined || dev.extra.tab === "overview" ? "" : `/${dev.extra.tab}`;
  return `/profiles/${id}${tab}`;
}

/** The reference project card: «Nebula L2» on the tab of the state (the checklist has no tab in its path). */
function projectRoute(dev: ScreenSelection): string {
  const tab =
    dev.extra.tab === undefined || dev.extra.tab === "checklist" ? "" : `/${dev.extra.tab}`;
  return `/projects/nebula${tab}`;
}

/** The reference settings tab: the general one has no tab in its path (S01). */
function settingsRoute(dev: ScreenSelection): string {
  const tab = dev.extra.tab;
  return tab === undefined || tab === "general" ? "/settings" : `/settings/${tab}`;
}
