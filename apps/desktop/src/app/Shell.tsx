import { useRef } from "react";
import { Outlet, useLocation, useMatches, useNavigate } from "react-router";
import { useT } from "../core/i18n/I18nProvider";
import { useService } from "../core/services";
import { RunToasts } from "../modules/runs/RunToasts";
import { cls } from "../ui/cls";
import { PageActionsSlot, useOwnTitle } from "../ui/PageHead";
import { PageTitle } from "../ui/PageTitle";
import { ReadySignal } from "../ui/ReadySignal";
import { ToastProvider } from "../ui/Toasts";
import { Rail } from "./Rail";
import type { PageHandle } from "./router";
import styles from "./Shell.module.css";
import { StaleBanner } from "./StaleBanner";
import { StatusBar } from "./StatusBar";
import { screenKey } from "./screen-key";
import { UpdateBanner } from "./UpdateBanner";

function isPageHandle(handle: unknown): handle is PageHandle {
  return typeof handle === "object" && handle !== null && "titleKey" in handle;
}

/** The head of the page, set by the route (`handle`): its title and, on a card, the way back (E03). */
function PageHead() {
  const { t } = useT();
  const navigate = useNavigate();
  const match = useMatches().at(-1);
  const ownTitle = useOwnTitle();
  const handle = isPageHandle(match?.handle) ? match.handle : undefined;
  if (!handle) return <PageTitle title="" />;
  const parent = handle.parent;
  // A sub-page is named by its route (an exchange card), by its own data (a profile, P03; an own exchange, E09b) or
  // by its own title key (the batch), under the way back.
  // A route may name its page and leave the rest to the page (an own exchange, E09b).
  const named = handle.titleOf?.(match?.params ?? {});
  const own =
    named ??
    (handle.titleFromPage
      ? (ownTitle ?? "")
      : parent && !handle.titleOf
        ? t(handle.titleKey)
        : undefined);
  if (own === undefined || !parent) return <PageTitle title={t(handle.titleKey)} />;
  return (
    <PageTitle
      title={own}
      parent={{ label: t(parent.titleKey), onClick: () => navigate(parent.path) }}
    />
  );
}

/**
 * The frame of every screen: the rail, the page head (title and the actions a page puts there), the page body
 * and the status bar. A new screen enters softly once: the head and the body are new blocks per screen (C06); a
 * tab of a card is the same screen (`screenKey`). Toasts of every page stand over the status bar (PL04).
 */
/** Whether the shell has left its first screen: the first render does not animate (§7, a11y.mjs 11; Z02). */
function useMoved(screen: string): boolean {
  const first = useRef(screen);
  const moved = useRef(false);
  if (screen !== first.current) moved.current = true;
  return moved.current;
}

export function Shell() {
  const dev = useService("dev");
  const { pathname } = useLocation();
  const screen = screenKey(pathname, useMatches().at(-1)?.params ?? {});
  const entering = useMoved(screen) ? "" : undefined;

  return (
    <ToastProvider>
      <RunToasts />
      <div className={cls(styles.app)}>
        <Rail forcedTip={dev?.overlay === "rail-tip" ? "runs" : undefined} />
        <PageActionsSlot>
          {(actions) => (
            <div className={cls(styles.page)}>
              <header
                key={`head-${screen}`}
                className={cls(styles.head, entering === "" && styles.entering)}
                data-entering={entering}
              >
                <PageHead />
                {actions}
              </header>
              <main
                key={`body-${screen}`}
                className={cls(styles.body, entering === "" && styles.entering)}
                data-entering={entering}
              >
                <UpdateBanner />
                <StaleBanner />
                <Outlet />
              </main>
              <StatusBar />
            </div>
          )}
        </PageActionsSlot>
        <ReadySignal />
      </div>
    </ToastProvider>
  );
}
