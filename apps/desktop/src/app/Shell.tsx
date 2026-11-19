import { lazy, Suspense } from "react";
import { Outlet, useLocation, useMatches } from "react-router";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { cls } from "../ui/cls";
import { PageActionsSlot } from "../ui/PageHead";
import { PageTitle } from "../ui/PageTitle";
import { ReadySignal, useReadyHold } from "../ui/ReadySignal";
import { Rail } from "./Rail";
import styles from "./Shell.module.css";
import { StaleBanner } from "./StaleBanner";
import { StatusBar } from "./StatusBar";

// The dev overlays exist only in `pnpm dev` and in the stub build mode; a production build drops them.
const STUB = import.meta.env.DEV || import.meta.env.MODE === "stub";
const DevOverlay = STUB
  ? lazy(async () => ({ default: (await import("./dev/DevOverlay")).DevOverlay }))
  : undefined;

/** Holds the ready signal while the dev overlay loads. */
function Holding() {
  useReadyHold(true);
  return null;
}

/** The catalog key of the page title, set by the route (`handle.titleKey`). */
function useTitleKey(): string | undefined {
  const handle = useMatches().at(-1)?.handle;
  if (typeof handle === "object" && handle !== null && "titleKey" in handle) {
    return typeof handle.titleKey === "string" ? handle.titleKey : undefined;
  }
  return undefined;
}

/**
 * The frame of every screen: the rail, the page head (title and the actions a page puts there), the page body
 * and the status bar. A new screen enters softly once: the head and the body are new blocks per path (C06).
 */
export function Shell() {
  const { t } = useT();
  const dev = useService("dev");
  const titleKey = useTitleKey();
  const { pathname } = useLocation();

  return (
    <div className={cls(styles.app)}>
      <Rail forcedTip={dev?.overlay === "rail-tip" ? "runs" : undefined} />
      <PageActionsSlot>
        {(actions) => (
          <div className={cls(styles.page)}>
            <header
              key={`head-${pathname}`}
              className={cls(styles.head, styles.entering)}
              data-entering=""
            >
              <PageTitle title={titleKey ? t(titleKey) : ""} />
              {actions}
            </header>
            <main
              key={`body-${pathname}`}
              className={cls(styles.body, styles.entering)}
              data-entering=""
            >
              <StaleBanner />
              <Outlet />
            </main>
            <StatusBar />
          </div>
        )}
      </PageActionsSlot>
      {DevOverlay && dev?.overlay ? (
        <Suspense fallback={<Holding />}>
          <DevOverlay />
        </Suspense>
      ) : null}
      <ReadySignal />
    </div>
  );
}
